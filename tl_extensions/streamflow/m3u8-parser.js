// m3u8-parser.js - Phân tích playlist HLS/DASH, tính thời lượng, byte-range, AES-128 key, discontinuity & audio track
const NON_VIDEO_SEGMENT_EXT_RE = /\.(aac|mp3|m4a|ogg|oga|opus|wav|flac|weba|ac3|ec3|vtt|webvtt|srt|ass|ssa|sub|ttml|dfxp)(\?.*)?$/i;

function parseAttributeList(attrStr) {
  const attrs = {};
  const re = /([A-Z0-9-]+)=("([^"]*)"|[^,]*)/gi;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1].toUpperCase()] = m[3] !== undefined ? m[3] : m[2];
  }
  return attrs;
}

function parseHexIv(hexStr) {
  if (!hexStr) return null;
  let clean = hexStr.trim().replace(/^0x/i, '');
  if (clean.length > 32) return null;
  clean = clean.padStart(32, '0');
  const iv = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    iv[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return iv;
}

function parseByteRangeValue(value, prevEndByUri, targetUri) {
  const parts = value.trim().split('@');
  const length = parseInt(parts[0], 10);
  if (!Number.isFinite(length) || length <= 0) return null;
  let start;
  if (parts.length > 1 && parts[1] !== '') {
    start = parseInt(parts[1], 10);
  } else {
    start = prevEndByUri.has(targetUri) ? prevEndByUri.get(targetUri) + 1 : 0;
  }
  const end = start + length - 1;
  prevEndByUri.set(targetUri, end);
  return { start, end };
}

async function parseM3U8Info(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const text = await res.text();

    // Trường hợp DASH MPD
    if (/<MPD[\s>]/i.test(text)) {
      return parseMpdInfo(text);
    }

    if (!text.includes('#EXTM3U')) {
      return {
        isValid: false,
        isVideo: false,
        durationStr: 'Không hợp lệ',
        totalSeconds: 0,
        totalSegments: 0,
        isLive: false,
        segments: []
      };
    }

    // Trường hợp 1: Master Playlist (chứa nhiều luồng phụ)
    if (text.includes('#EXT-X-STREAM-INF')) {
      const variants = parseMasterVariantsList(text, url);
      if (variants.length > 0) {
        const subInfo = await parseSinglePlaylist(variants[0].url);
        return {
          ...subInfo,
          isMaster: true,
          subUrl: variants[0].url,
          audioUrl: variants[0].audioUrl || null,
          variants
        };
      }
      return {
        isValid: false,
        isVideo: false,
        durationStr: 'Không có luồng video',
        totalSeconds: 0,
        totalSegments: 0,
        isLive: false,
        segments: []
      };
    }

    // Trường hợp 2: Single Media Playlist
    return parseSinglePlaylistText(text, url);
  } catch (err) {
    console.warn('Lỗi khi phân tích playlist:', err);
    return {
      isValid: true,
      isVideo: true,
      durationStr: 'Không xác định',
      totalSeconds: 0,
      totalSegments: 0,
      isLive: false,
      segments: []
    };
  }
}

function parseMasterVariantsList(text, baseUrl) {
  const lines = text.split('\n');
  const list = [];
  const seenUrls = new Set();
  const audioGroups = new Map();

  // Thu thập các Audio Group từ #EXT-X-MEDIA:TYPE=AUDIO
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-MEDIA:')) continue;
    const attrs = parseAttributeList(line.slice('#EXT-X-MEDIA:'.length));
    if ((attrs.TYPE || '').toUpperCase() === 'AUDIO' && attrs['GROUP-ID'] && attrs.URI) {
      try {
        const audioAbsUrl = new URL(attrs.URI, baseUrl).href;
        const groupId = attrs['GROUP-ID'];
        const isDefault = (attrs.DEFAULT || '').toUpperCase() === 'YES' || (attrs.AUTOSELECT || '').toUpperCase() === 'YES';
        const existing = audioGroups.get(groupId);
        if (!existing || (isDefault && !existing.isDefault)) {
          audioGroups.set(groupId, { url: audioAbsUrl, isDefault });
        }
      } catch (e) {}
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;

    const attrs = parseAttributeList(line.slice('#EXT-X-STREAM-INF:'.length));
    const resStr = attrs.RESOLUTION && /^\d+x\d+$/i.test(attrs.RESOLUTION) ? attrs.RESOLUTION : 'Tự động';
    const bw = attrs.BANDWIDTH ? parseInt(attrs.BANDWIDTH, 10) : 0;
    const codecs = attrs.CODECS || '';
    const isAudioOnly = codecs
      && resStr === 'Tự động'
      && /^(mp4a|ac-3|ec-3|opus|vorbis|flac|mp3)(\.[^,"']+)?$/i.test(codecs.trim());
    const audioGroupId = attrs.AUDIO || null;
    const audioEntry = audioGroupId ? audioGroups.get(audioGroupId) : null;

    for (let j = i + 1; j < lines.length; j++) {
      const nextLine = lines[j].trim();
      if (nextLine && !nextLine.startsWith('#')) {
        i = j;
        if (!isAudioOnly) {
          try {
            const absUrl = new URL(nextLine, baseUrl).href;
            if (!seenUrls.has(absUrl)) {
              seenUrls.add(absUrl);
              list.push({
                res: resStr,
                bw: Number.isFinite(bw) ? bw : 0,
                url: absUrl,
                audioUrl: audioEntry ? audioEntry.url : null
              });
            }
          } catch (e) {}
        }
        break;
      }
    }
  }

  list.sort((a, b) => b.bw - a.bw);
  return list;
}

function parseMpdInfo(text) {
  const hasVideo = /<AdaptationSet[^>]+(contentType=["']video["']|mimeType=["']video\/)/i.test(text)
    || /<Representation[^>]+mimeType=["']video\//i.test(text);
  const hasOnlyNonVideo = /<AdaptationSet[^>]+(contentType=["'](audio|text)["']|mimeType=["'](audio|text)\/)/i.test(text)
    && !hasVideo;

  const isLive = /type=["']dynamic["']/i.test(text);
  const durMatch = text.match(/mediaPresentationDuration=["']PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?["']/i);
  let totalSeconds = 0;
  if (durMatch) {
    const h = parseInt(durMatch[1] || '0', 10);
    const m = parseInt(durMatch[2] || '0', 10);
    const s = parseFloat(durMatch[3] || '0');
    totalSeconds = h * 3600 + m * 60 + s;
  }

  return {
    isValid: true,
    isVideo: !hasOnlyNonVideo,
    isMpd: true,
    durationStr: formatDuration(totalSeconds, isLive),
    totalSeconds,
    totalSegments: 0,
    isLive,
    initSegmentUrl: null,
    initByteRange: null,
    segments: []
  };
}

async function parseSinglePlaylist(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  const text = await res.text();
  return parseSinglePlaylistText(text, url);
}

function parseSinglePlaylistText(text, baseUrl) {
  if (!text || !text.includes('#EXTM3U')) {
    return {
      isValid: false,
      isVideo: false,
      durationStr: 'Không hợp lệ',
      totalSeconds: 0,
      totalSegments: 0,
      isLive: false,
      initSegmentUrl: null,
      initByteRange: null,
      segments: []
    };
  }

  const lines = text.split('\n');
  const segments = [];
  const prevEndByUri = new Map();

  let initSegmentUrl = null;
  let initByteRange = null;
  let totalSeconds = 0;
  let mediaSequence = 0;
  let currentKey = null;
  let pendingByteRange = null;
  let pendingDiscontinuity = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
      const seq = parseInt(line.slice('#EXT-X-MEDIA-SEQUENCE:'.length), 10);
      if (Number.isFinite(seq)) mediaSequence = seq;
      continue;
    }

    if (line.startsWith('#EXT-X-DISCONTINUITY')) {
      pendingDiscontinuity = true;
      continue;
    }

    if (line.startsWith('#EXT-X-KEY:')) {
      const attrs = parseAttributeList(line.slice('#EXT-X-KEY:'.length));
      const method = (attrs.METHOD || 'NONE').toUpperCase();
      if (method === 'NONE') {
        currentKey = null;
      } else if (attrs.URI) {
        try {
          currentKey = {
            method,
            uri: new URL(attrs.URI, baseUrl).href,
            iv: parseHexIv(attrs.IV)
          };
        } catch (e) {
          currentKey = null;
        }
      }
      continue;
    }

    if (line.startsWith('#EXT-X-BYTERANGE:')) {
      pendingByteRange = line.slice('#EXT-X-BYTERANGE:'.length).trim();
      continue;
    }

    // fMP4 init segment (#EXT-X-MAP:URI="..."[,BYTERANGE="..."])
    if (line.startsWith('#EXT-X-MAP:')) {
      const attrs = parseAttributeList(line.slice('#EXT-X-MAP:'.length));
      if (attrs.URI) {
        try {
          initSegmentUrl = new URL(attrs.URI, baseUrl).href;
          if (attrs.BYTERANGE) {
            initByteRange = parseByteRangeValue(attrs.BYTERANGE, new Map(), initSegmentUrl);
          }
        } catch (e) {}
      }
      continue;
    }

    // Segment duration (#EXTINF:4.000,)
    if (line.startsWith('#EXTINF:')) {
      const durMatch = line.match(/#EXTINF:([\d.]+)/);
      const segDur = durMatch ? parseFloat(durMatch[1]) : 0;
      totalSeconds += segDur;

      // Dòng tiếp theo là URL của segment (có thể có tag BYTERANGE chen giữa)
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim();
        if (!nextLine) continue;
        if (nextLine.startsWith('#EXT-X-BYTERANGE:')) {
          pendingByteRange = nextLine.slice('#EXT-X-BYTERANGE:'.length).trim();
          continue;
        }
        if (nextLine.startsWith('#')) {
          continue;
        }

        const segUrl = new URL(nextLine, baseUrl).href;
        const byteRange = pendingByteRange
          ? parseByteRangeValue(pendingByteRange, prevEndByUri, segUrl)
          : null;

        segments.push({
          url: segUrl,
          duration: segDur,
          sequence: mediaSequence + segments.length,
          byteRange,
          key: currentKey ? { ...currentKey } : null,
          discontinuity: pendingDiscontinuity
        });

        pendingByteRange = null;
        pendingDiscontinuity = false;
        i = j;
        break;
      }
    }
  }

  const isVod = /#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(text);
  const isLive = segments.length > 0 && !text.includes('#EXT-X-ENDLIST') && !isVod;
  const isVideo = segments.length > 0 && !segments.every((seg) => NON_VIDEO_SEGMENT_EXT_RE.test(seg.url));

  return {
    isValid: segments.length > 0,
    isVideo,
    durationStr: formatDuration(totalSeconds, isLive),
    totalSeconds,
    totalSegments: segments.length,
    isLive,
    initSegmentUrl,
    initByteRange,
    segments
  };
}

function formatDuration(totalSeconds, isLive) {
  if (isLive) return '🔴 Trực tiếp (Live)';
  if (!totalSeconds || totalSeconds <= 0) return 'Không rõ';

  const s = Math.round(totalSeconds);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;

  const pad = (n) => String(n).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
