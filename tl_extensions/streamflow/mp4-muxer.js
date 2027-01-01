// mp4-muxer.js - Bộ chuyển đổi MPEG-TS / fMP4 sang Classic MP4 chuẩn (faststart + full seek index)
(function (root) {
  'use strict';

  const SAMPLING_FREQS = [
    96000, 88200, 64000, 48000, 44100, 32000,
    24000, 22050, 16000, 12000, 11025, 8000, 7350
  ];

  const TS_CLOCK_WRAP = 8589934592; // 2^33
  const TS_TIMESCALE = 90000;

  // ================== Tiện ích đọc/ghi nhị phân ==================
  function readU16(buf, off) {
    return ((buf[off] << 8) | buf[off + 1]) >>> 0;
  }

  function readU32(buf, off) {
    return (
      ((buf[off] << 24) |
        (buf[off + 1] << 16) |
        (buf[off + 2] << 8) |
        buf[off + 3]) >>>
      0
    );
  }

  function readI32(buf, off) {
    return (
      (buf[off] << 24) |
      (buf[off + 1] << 16) |
      (buf[off + 2] << 8) |
      buf[off + 3]
    );
  }

  function readU64(buf, off) {
    const hi = readU32(buf, off);
    const lo = readU32(buf, off + 4);
    return hi * 4294967296 + lo;
  }

  function readFourCC(buf, off) {
    return String.fromCharCode(buf[off], buf[off + 1], buf[off + 2], buf[off + 3]);
  }

  function writeU16(buf, off, val) {
    buf[off] = (val >>> 8) & 0xff;
    buf[off + 1] = val & 0xff;
  }

  function writeU32(buf, off, val) {
    buf[off] = (val >>> 24) & 0xff;
    buf[off + 1] = (val >>> 16) & 0xff;
    buf[off + 2] = (val >>> 8) & 0xff;
    buf[off + 3] = val & 0xff;
  }

  function writeU64(buf, off, val) {
    const hi = Math.floor(val / 4294967296);
    const lo = val >>> 0;
    writeU32(buf, off, hi);
    writeU32(buf, off + 4, lo);
  }

  function strBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      out[i] = str.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function concatUint8Arrays(arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) {
      total += arrays[i].byteLength;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], offset);
      offset += arrays[i].byteLength;
    }
    return out;
  }

  function box(type, ...payloads) {
    let size = 8;
    for (let i = 0; i < payloads.length; i++) {
      size += payloads[i].byteLength;
    }
    const out = new Uint8Array(size);
    writeU32(out, 0, size);
    out[4] = type.charCodeAt(0);
    out[5] = type.charCodeAt(1);
    out[6] = type.charCodeAt(2);
    out[7] = type.charCodeAt(3);
    let offset = 8;
    for (let i = 0; i < payloads.length; i++) {
      out.set(payloads[i], offset);
      offset += payloads[i].byteLength;
    }
    return out;
  }

  function fullBox(type, version, flags, ...payloads) {
    const header = new Uint8Array(4);
    header[0] = version & 0xff;
    header[1] = (flags >>> 16) & 0xff;
    header[2] = (flags >>> 8) & 0xff;
    header[3] = flags & 0xff;
    return box(type, header, ...payloads);
  }

  // ================== Exp-Golomb BitReader & SPS Parser ==================
  class ExpGolomb {
    constructor(data) {
      this.data = data;
      this.bytesAvailable = data.byteLength;
      this.word = 0;
      this.bitsAvailable = 0;
      this.loadWord();
    }

    loadWord() {
      const position = this.data.byteLength - this.bytesAvailable;
      const workingBytes = new Uint8Array(4);
      const availableBytes = Math.min(4, this.bytesAvailable);
      if (availableBytes === 0) return;
      workingBytes.set(this.data.subarray(position, position + availableBytes));
      this.word = readU32(workingBytes, 0);
      this.bitsAvailable = availableBytes * 8;
      this.bytesAvailable -= availableBytes;
    }

    skipBits(count) {
      let skipBytes;
      if (this.bitsAvailable > count) {
        this.word <<= count;
        this.bitsAvailable -= count;
      } else {
        count -= this.bitsAvailable;
        skipBytes = count >> 3;
        count -= skipBytes << 3;
        this.bytesAvailable -= skipBytes;
        this.loadWord();
        this.word <<= count;
        this.bitsAvailable -= count;
      }
    }

    readBits(size) {
      let bits = Math.min(this.bitsAvailable, size);
      let valu = this.word >>> (32 - bits);
      if (size > 32) return 0;
      this.bitsAvailable -= bits;
      if (this.bitsAvailable > 0) {
        this.word <<= bits;
      } else if (this.bytesAvailable > 0) {
        this.loadWord();
      }
      bits = size - bits;
      if (bits > 0 && this.bitsAvailable) {
        return (valu << bits) | this.readBits(bits);
      }
      return valu;
    }

    skipLZ() {
      let leadingZeroCount;
      for (leadingZeroCount = 0; leadingZeroCount < this.bitsAvailable; ++leadingZeroCount) {
        if ((this.word & (0x80000000 >>> leadingZeroCount)) !== 0) {
          this.word <<= leadingZeroCount;
          this.bitsAvailable -= leadingZeroCount;
          return leadingZeroCount;
        }
      }
      if (this.bytesAvailable === 0) return leadingZeroCount;
      this.loadWord();
      return leadingZeroCount + this.skipLZ();
    }

    skipUEG() {
      this.skipBits(1 + this.skipLZ());
    }

    skipEG() {
      this.skipBits(1 + this.skipLZ());
    }

    readUEG() {
      const clz = this.skipLZ();
      return this.readBits(clz + 1) - 1;
    }

    readBoolean() {
      return this.readBits(1) === 1;
    }

    readUByte() {
      return this.readBits(8);
    }
  }

  function removeEmulationPrevention(nalu) {
    const out = [];
    const len = nalu.byteLength;
    for (let i = 0; i < len; i++) {
      if (i + 2 < len && nalu[i] === 0 && nalu[i + 1] === 0 && nalu[i + 2] === 3) {
        out.push(0, 0);
        i += 2;
      } else {
        out.push(nalu[i]);
      }
    }
    return new Uint8Array(out);
  }

  function skipScalingList(reader, count) {
    let lastScale = 8;
    let nextScale = 8;
    for (let j = 0; j < count; j++) {
      if (nextScale !== 0) {
        const clz = reader.skipLZ();
        const val = reader.readBits(clz + 1) - 1;
        const deltaScale = (val & 1) ? (val + 1) >> 1 : -(val >> 1);
        nextScale = (lastScale + deltaScale + 256) % 256;
      }
      lastScale = nextScale === 0 ? lastScale : nextScale;
    }
  }

  function parseH264Sps(spsNalu) {
    try {
      const rbsp = removeEmulationPrevention(spsNalu.subarray(1));
      const reader = new ExpGolomb(rbsp);
      const profileIdc = reader.readUByte();
      reader.skipBits(8); // constraint_set flags
      reader.skipBits(8); // level_idc
      reader.skipUEG(); // seq_parameter_set_id

      let chromaFormatIdc = 1;
      let bitDepthLumaMinus8 = 0;
      let bitDepthChromaMinus8 = 0;
      let separateColourPlaneFlag = 0;

      if (
        profileIdc === 100 || profileIdc === 110 || profileIdc === 122 ||
        profileIdc === 244 || profileIdc === 44 || profileIdc === 83 ||
        profileIdc === 86 || profileIdc === 118 || profileIdc === 128 ||
        profileIdc === 138 || profileIdc === 139 || profileIdc === 134 || profileIdc === 135
      ) {
        chromaFormatIdc = reader.readUEG();
        if (chromaFormatIdc === 3) {
          separateColourPlaneFlag = reader.readBits(1);
        }
        bitDepthLumaMinus8 = reader.readUEG();
        bitDepthChromaMinus8 = reader.readUEG();
        reader.skipBits(1); // qpprime_y_zero_transform_bypass_flag
        if (reader.readBoolean()) {
          const scalingListCount = chromaFormatIdc !== 3 ? 8 : 12;
          for (let i = 0; i < scalingListCount; i++) {
            if (reader.readBoolean()) {
              skipScalingList(reader, i < 6 ? 16 : 64);
            }
          }
        }
      }

      reader.skipUEG(); // log2_max_frame_num_minus4
      const picOrderCntType = reader.readUEG();
      if (picOrderCntType === 0) {
        reader.skipUEG();
      } else if (picOrderCntType === 1) {
        reader.skipBits(1);
        reader.skipEG();
        reader.skipEG();
        const numRefFramesInPicOrderCntCycle = reader.readUEG();
        for (let i = 0; i < numRefFramesInPicOrderCntCycle; i++) {
          reader.skipEG();
        }
      }

      reader.skipUEG(); // max_num_ref_frames
      reader.skipBits(1); // gaps_in_frame_num_value_allowed_flag

      const picWidthInMbsMinus1 = reader.readUEG();
      const picHeightInMapUnitsMinus1 = reader.readUEG();
      const frameMbsOnlyFlag = reader.readBits(1);
      if (frameMbsOnlyFlag === 0) {
        reader.skipBits(1);
      }
      reader.skipBits(1); // direct_8x8_inference_flag

      let cropLeft = 0;
      let cropRight = 0;
      let cropTop = 0;
      let cropBottom = 0;
      if (reader.readBoolean()) {
        cropLeft = reader.readUEG();
        cropRight = reader.readUEG();
        cropTop = reader.readUEG();
        cropBottom = reader.readUEG();
      }

      let subWidthC = 1;
      let subHeightC = 1;
      if (separateColourPlaneFlag === 0) {
        if (chromaFormatIdc === 1) {
          subWidthC = 2;
          subHeightC = 2;
        } else if (chromaFormatIdc === 2) {
          subWidthC = 2;
          subHeightC = 1;
        }
      }
      const cropUnitX = subWidthC;
      const cropUnitY = subHeightC * (2 - frameMbsOnlyFlag);

      const width = (picWidthInMbsMinus1 + 1) * 16 - (cropLeft + cropRight) * cropUnitX;
      const height = (2 - frameMbsOnlyFlag) * (picHeightInMapUnitsMinus1 + 1) * 16 - (cropTop + cropBottom) * cropUnitY;

      return {
        width: width > 0 ? width : 1920,
        height: height > 0 ? height : 1080,
        profileIdc,
        chromaFormatIdc,
        bitDepthLumaMinus8,
        bitDepthChromaMinus8
      };
    } catch (e) {
      return {
        width: 1920,
        height: 1080,
        profileIdc: spsNalu[1] || 100,
        chromaFormatIdc: 1,
        bitDepthLumaMinus8: 0,
        bitDepthChromaMinus8: 0
      };
    }
  }

  function parseHevcSps(spsNalu) {
    try {
      const rbsp = removeEmulationPrevention(spsNalu.subarray(2));
      const reader = new ExpGolomb(rbsp);
      reader.skipBits(4); // sps_video_parameter_set_id
      const maxSubLayersMinus1 = reader.readBits(3);
      reader.skipBits(1); // sps_temporal_id_nesting_flag

      // profile_tier_level
      const profileSpace = reader.readBits(2);
      const tierFlag = reader.readBits(1);
      const profileIdc = reader.readBits(5);
      const profileCompatibilityFlags = [
        reader.readUByte(),
        reader.readUByte(),
        reader.readUByte(),
        reader.readUByte()
      ];
      const constraintIndicatorFlags = [
        reader.readUByte(),
        reader.readUByte(),
        reader.readUByte(),
        reader.readUByte(),
        reader.readUByte(),
        reader.readUByte()
      ];
      const levelIdc = reader.readUByte();

      const subLayerProfilePresentFlag = [];
      const subLayerLevelPresentFlag = [];
      for (let i = 0; i < maxSubLayersMinus1; i++) {
        subLayerProfilePresentFlag.push(reader.readBoolean());
        subLayerLevelPresentFlag.push(reader.readBoolean());
      }
      if (maxSubLayersMinus1 > 0) {
        for (let i = maxSubLayersMinus1; i < 8; i++) {
          reader.skipBits(2);
        }
      }
      for (let i = 0; i < maxSubLayersMinus1; i++) {
        if (subLayerProfilePresentFlag[i]) reader.skipBits(88);
        if (subLayerLevelPresentFlag[i]) reader.skipBits(8);
      }

      reader.skipUEG(); // sps_seq_parameter_set_id
      const chromaFormatIdc = reader.readUEG();
      if (chromaFormatIdc === 3) reader.skipBits(1);
      const picWidth = reader.readUEG();
      const picHeight = reader.readUEG();

      let cropLeft = 0;
      let cropRight = 0;
      let cropTop = 0;
      let cropBottom = 0;
      if (reader.readBoolean()) {
        cropLeft = reader.readUEG();
        cropRight = reader.readUEG();
        cropTop = reader.readUEG();
        cropBottom = reader.readUEG();
      }
      const subWidthC = (chromaFormatIdc === 1 || chromaFormatIdc === 2) ? 2 : 1;
      const subHeightC = chromaFormatIdc === 1 ? 2 : 1;

      const bitDepthLumaMinus8 = reader.readUEG();
      const bitDepthChromaMinus8 = reader.readUEG();

      const width = picWidth - (cropLeft + cropRight) * subWidthC;
      const height = picHeight - (cropTop + cropBottom) * subHeightC;

      return {
        width: width > 0 ? width : 1920,
        height: height > 0 ? height : 1080,
        profileSpace,
        tierFlag,
        profileIdc,
        profileCompatibilityFlags,
        constraintIndicatorFlags,
        levelIdc,
        chromaFormatIdc,
        bitDepthLumaMinus8,
        bitDepthChromaMinus8
      };
    } catch (e) {
      return {
        width: 1920,
        height: 1080,
        profileSpace: 0,
        tierFlag: 0,
        profileIdc: 1,
        profileCompatibilityFlags: [0x60, 0, 0, 0],
        constraintIndicatorFlags: [0x90, 0, 0, 0, 0, 0],
        levelIdc: 120,
        chromaFormatIdc: 1,
        bitDepthLumaMinus8: 0,
        bitDepthChromaMinus8: 0
      };
    }
  }

  // ================== MPEG-TS Demuxer ==================
  function parseTsTimestamp(buf, offset) {
    // 33-bit timestamp in 5 bytes
    const hi = (buf[offset] & 0x0e) >>> 1; // top 3 bits (32..30)
    const mid =
      ((buf[offset + 1] & 0xff) << 22) |
      ((buf[offset + 2] & 0xfe) << 14) |
      ((buf[offset + 3] & 0xff) << 7) |
      ((buf[offset + 4] & 0xfe) >>> 1);
    return hi * 1073741824 + (mid >>> 0);
  }

  function findTsPacketLayout(data) {
    const len = data.byteLength;
    for (let i = 0; i < Math.min(len, 1024); i++) {
      if (data[i] === 0x47) {
        if (i + 188 >= len || data[i + 188] === 0x47) {
          return { start: i, stride: 188 };
        }
        if (i + 192 < len && data[i + 192] === 0x47 && (i + 384 >= len || data[i + 384] === 0x47)) {
          return { start: i, stride: 192 };
        }
      }
    }
    return null;
  }

  function splitAnnexBNalus(data) {
    const nalus = [];
    const len = data.byteLength;
    let i = 0;
    let naluStart = -1;

    while (i < len) {
      if (i + 2 < len && data[i] === 0 && data[i + 1] === 0) {
        if (data[i + 2] === 1) {
          if (naluStart !== -1 && i > naluStart) {
            nalus.push(data.subarray(naluStart, i));
          }
          i += 3;
          naluStart = i;
          continue;
        } else if (i + 3 < len && data[i + 2] === 0 && data[i + 3] === 1) {
          if (naluStart !== -1 && i > naluStart) {
            nalus.push(data.subarray(naluStart, i));
          }
          i += 4;
          naluStart = i;
          continue;
        }
      }
      i++;
    }

    if (naluStart !== -1 && len > naluStart) {
      nalus.push(data.subarray(naluStart, len));
    }
    return nalus;
  }

  function extractH264Sample(pesPayload, dts, pts, state) {
    const rawNalus = splitAnnexBNalus(pesPayload);
    const outNalus = [];
    let isKeyframe = false;
    let totalBytes = 0;

    for (let i = 0; i < rawNalus.length; i++) {
      const nalu = rawNalus[i];
      if (nalu.byteLength === 0) continue;
      const naluType = nalu[0] & 0x1f;

      if (naluType === 9) {
        // Access Unit Delimiter - bỏ qua trong AVCC
        continue;
      }
      if (naluType === 7) {
        state.sps = nalu.slice();
        continue;
      }
      if (naluType === 8) {
        state.pps = nalu.slice();
        continue;
      }
      if (naluType === 5) {
        isKeyframe = true;
      }
      outNalus.push(nalu);
      totalBytes += 4 + nalu.byteLength;
    }

    if (outNalus.length === 0) return null;

    const sampleData = new Uint8Array(totalBytes);
    let offset = 0;
    for (let i = 0; i < outNalus.length; i++) {
      const nalu = outNalus[i];
      writeU32(sampleData, offset, nalu.byteLength);
      offset += 4;
      sampleData.set(nalu, offset);
      offset += nalu.byteLength;
    }

    return {
      data: sampleData,
      dts,
      pts,
      isKeyframe
    };
  }

  function extractHevcSample(pesPayload, dts, pts, state) {
    const rawNalus = splitAnnexBNalus(pesPayload);
    const outNalus = [];
    let isKeyframe = false;
    let totalBytes = 0;

    for (let i = 0; i < rawNalus.length; i++) {
      const nalu = rawNalus[i];
      if (nalu.byteLength < 2) continue;
      const naluType = (nalu[0] >>> 1) & 0x3f;

      if (naluType === 35) continue; // AUD
      if (naluType === 32) {
        state.vps = nalu.slice();
        continue;
      }
      if (naluType === 33) {
        state.sps = nalu.slice();
        continue;
      }
      if (naluType === 34) {
        state.pps = nalu.slice();
        continue;
      }
      if (naluType >= 16 && naluType <= 21) {
        isKeyframe = true;
      }
      outNalus.push(nalu);
      totalBytes += 4 + nalu.byteLength;
    }

    if (outNalus.length === 0) return null;

    const sampleData = new Uint8Array(totalBytes);
    let offset = 0;
    for (let i = 0; i < outNalus.length; i++) {
      const nalu = outNalus[i];
      writeU32(sampleData, offset, nalu.byteLength);
      offset += 4;
      sampleData.set(nalu, offset);
      offset += nalu.byteLength;
    }

    return {
      data: sampleData,
      dts,
      pts,
      isKeyframe
    };
  }

  function parseAdtsFrames(pesPayload, basePts90k, audioState) {
    const frames = [];
    const len = pesPayload.byteLength;
    let pos = 0;
    let frameIndex = 0;

    while (pos + 7 <= len) {
      if (pesPayload[pos] === 0xff && (pesPayload[pos + 1] & 0xf0) === 0xf0) {
        const protectionAbsent = pesPayload[pos + 1] & 0x01;
        const headerLen = protectionAbsent ? 7 : 9;
        const profile = ((pesPayload[pos + 2] & 0xc0) >>> 6) + 1;
        const freqIdx = (pesPayload[pos + 2] & 0x3c) >>> 2;
        const channelConfig = ((pesPayload[pos + 2] & 0x01) << 2) | ((pesPayload[pos + 3] & 0xc0) >>> 6);
        const frameLength =
          ((pesPayload[pos + 3] & 0x03) << 11) |
          (pesPayload[pos + 4] << 3) |
          ((pesPayload[pos + 5] & 0xe0) >>> 5);

        if (frameLength < headerLen || pos + frameLength > len) {
          break;
        }

        const sampleRate = SAMPLING_FREQS[freqIdx] || 44100;
        if (!audioState.configured) {
          audioState.configured = true;
          audioState.audioObjectType = profile;
          audioState.samplingFreqIndex = freqIdx;
          audioState.sampleRate = sampleRate;
          audioState.channelConfig = channelConfig || 2;
        }

        const frameData = pesPayload.subarray(pos + headerLen, pos + frameLength).slice();
        const frameDuration90k = (1024 * TS_TIMESCALE) / sampleRate;
        const pts90k = basePts90k + frameIndex * frameDuration90k;

        frames.push({
          data: frameData,
          pts90k,
          sampleDuration: 1024
        });

        pos += frameLength;
        frameIndex++;
      } else {
        pos++;
      }
    }

    return frames;
  }

  function demuxTsSegment(segmentBytes, sharedState) {
    const layout = findTsPacketLayout(segmentBytes);
    if (!layout) {
      return null;
    }

    const { start, stride } = layout;
    const len = segmentBytes.byteLength;
    const pesBuffers = new Map();
    const videoSamples = [];
    const audioSamples = [];

    let pmtPid = sharedState.pmtPid;
    let videoPid = sharedState.videoPid;
    let audioPid = sharedState.audioPid;
    let videoCodec = sharedState.videoCodec;
    let audioCodec = sharedState.audioCodec;

    function flushPes(pid) {
      const chunks = pesBuffers.get(pid);
      if (!chunks || chunks.length === 0) return;
      pesBuffers.delete(pid);

      const pes = chunks.length === 1 ? chunks[0] : concatUint8Arrays(chunks);
      if (pes.byteLength < 9) return;
      if (pes[0] !== 0x00 || pes[1] !== 0x00 || pes[2] !== 0x01) return;

      const flags = (pes[7] & 0xc0) >>> 6;
      const headerDataLen = pes[8];
      const payloadStart = 9 + headerDataLen;
      if (payloadStart >= pes.byteLength) return;

      let pts = null;
      let dts = null;
      if (flags === 2 && pes.byteLength >= 14) {
        pts = parseTsTimestamp(pes, 9);
        dts = pts;
      } else if (flags === 3 && pes.byteLength >= 19) {
        pts = parseTsTimestamp(pes, 9);
        dts = parseTsTimestamp(pes, 14);
      }

      const payload = pes.subarray(payloadStart);

      if (pid === videoPid) {
        if (dts === null) {
          dts = sharedState.lastRawVideoDts !== null ? sharedState.lastRawVideoDts + 3000 : 0;
          pts = dts;
        }
        sharedState.lastRawVideoDts = dts;
        const sample = videoCodec === 'hevc'
          ? extractHevcSample(payload, dts, pts, sharedState.videoState)
          : extractH264Sample(payload, dts, pts, sharedState.videoState);
        if (sample) {
          videoSamples.push(sample);
        }
      } else if (pid === audioPid && audioCodec === 'aac') {
        if (pts === null) {
          pts = sharedState.lastRawAudioPts !== null ? sharedState.lastRawAudioPts + 1920 : 0;
        }
        sharedState.lastRawAudioPts = pts;
        const frames = parseAdtsFrames(payload, pts, sharedState.audioState);
        for (let i = 0; i < frames.length; i++) {
          audioSamples.push(frames[i]);
        }
      }
    }

    for (let offset = start; offset + stride <= len; offset += stride) {
      const pktOff = stride === 192 ? offset + 4 : offset;
      if (segmentBytes[pktOff] !== 0x47) continue;

      const pusi = (segmentBytes[pktOff + 1] & 0x40) !== 0;
      const pid = ((segmentBytes[pktOff + 1] & 0x1f) << 8) | segmentBytes[pktOff + 2];
      const afc = (segmentBytes[pktOff + 3] & 0x30) >>> 4;

      if (afc === 0 || afc === 2) continue;

      let payloadOff = 4;
      if (afc === 3) {
        const adaptLen = segmentBytes[pktOff + 4];
        payloadOff = 5 + adaptLen;
      }
      if (payloadOff >= 188) continue;

      const pktPayload = segmentBytes.subarray(pktOff + payloadOff, pktOff + 188);

      if (pid === 0) {
        // PAT
        const ptr = pusi ? pktPayload[0] + 1 : 0;
        if (ptr + 8 <= pktPayload.byteLength) {
          const secLen = ((pktPayload[ptr + 1] & 0x0f) << 8) | pktPayload[ptr + 2];
          const secEnd = Math.min(pktPayload.byteLength, ptr + 3 + secLen - 4);
          for (let pos = ptr + 8; pos + 4 <= secEnd; pos += 4) {
            const progNum = readU16(pktPayload, pos);
            const progPid = readU16(pktPayload, pos + 2) & 0x1fff;
            if (progNum !== 0) {
              pmtPid = progPid;
              sharedState.pmtPid = pmtPid;
              break;
            }
          }
        }
        continue;
      }

      if (pmtPid !== -1 && pid === pmtPid) {
        // PMT
        const ptr = pusi ? pktPayload[0] + 1 : 0;
        if (ptr + 12 <= pktPayload.byteLength) {
          const secLen = ((pktPayload[ptr + 1] & 0x0f) << 8) | pktPayload[ptr + 2];
          const secEnd = Math.min(pktPayload.byteLength, ptr + 3 + secLen - 4);
          const progInfoLen = readU16(pktPayload, ptr + 10) & 0x0fff;
          let pos = ptr + 12 + progInfoLen;
          while (pos + 5 <= secEnd) {
            const streamType = pktPayload[pos];
            const elemPid = readU16(pktPayload, pos + 1) & 0x1fff;
            const esInfoLen = readU16(pktPayload, pos + 3) & 0x0fff;
            if (streamType === 0x1b && videoPid === -1) {
              videoPid = elemPid;
              videoCodec = 'avc';
              sharedState.videoPid = videoPid;
              sharedState.videoCodec = videoCodec;
            } else if (streamType === 0x24 && videoPid === -1) {
              videoPid = elemPid;
              videoCodec = 'hevc';
              sharedState.videoPid = videoPid;
              sharedState.videoCodec = videoCodec;
            } else if (streamType === 0x0f && audioPid === -1) {
              audioPid = elemPid;
              audioCodec = 'aac';
              sharedState.audioPid = audioPid;
              sharedState.audioCodec = audioCodec;
            }
            pos += 5 + esInfoLen;
          }
        }
        continue;
      }

      if (pid === videoPid || pid === audioPid) {
        if (pusi) {
          flushPes(pid);
          pesBuffers.set(pid, [pktPayload]);
        } else {
          const arr = pesBuffers.get(pid);
          if (arr) {
            arr.push(pktPayload);
          }
        }
      }
    }

    if (videoPid !== -1) flushPes(videoPid);
    if (audioPid !== -1) flushPes(audioPid);

    return { videoSamples, audioSamples };
  }

  // ================== Xây dựng hộp Codec Configuration (avcC / hvcC / esds) ==================
  function buildAvcCBox(sps, pps, spsInfo) {
    const profileIdc = sps[1];
    const compat = sps[2];
    const levelIdc = sps[3];
    const needHighExt =
      profileIdc !== 66 && profileIdc !== 77 && profileIdc !== 88;

    const parts = [
      new Uint8Array([
        0x01,
        profileIdc,
        compat,
        levelIdc,
        0xff, // 6 bits reserved (111111) + lengthSizeMinusOne (3 => 4 bytes)
        0xe1, // 3 bits reserved (111) + numOfSPS (1)
        (sps.byteLength >>> 8) & 0xff,
        sps.byteLength & 0xff
      ]),
      sps,
      new Uint8Array([
        0x01, // numOfPPS (1)
        (pps.byteLength >>> 8) & 0xff,
        pps.byteLength & 0xff
      ]),
      pps
    ];

    if (needHighExt) {
      parts.push(
        new Uint8Array([
          0xfc | (spsInfo.chromaFormatIdc & 0x03),
          0xf8 | (spsInfo.bitDepthLumaMinus8 & 0x07),
          0xf8 | (spsInfo.bitDepthChromaMinus8 & 0x07),
          0x00
        ])
      );
    }

    return box('avcC', concatUint8Arrays(parts));
  }

  function buildHvcCBox(vps, sps, pps, info) {
    const arrays = [];
    if (vps) arrays.push({ type: 32, nalu: vps });
    if (sps) arrays.push({ type: 33, nalu: sps });
    if (pps) arrays.push({ type: 34, nalu: pps });

    const header = new Uint8Array(23);
    header[0] = 1; // configurationVersion
    header[1] = ((info.profileSpace & 0x03) << 6) | ((info.tierFlag & 0x01) << 5) | (info.profileIdc & 0x1f);
    for (let i = 0; i < 4; i++) header[2 + i] = info.profileCompatibilityFlags[i] || 0;
    for (let i = 0; i < 6; i++) header[6 + i] = info.constraintIndicatorFlags[i] || 0;
    header[12] = info.levelIdc & 0xff;
    header[13] = 0xf0;
    header[14] = 0x00;
    header[15] = 0xfc;
    header[16] = 0xfc | (info.chromaFormatIdc & 0x03);
    header[17] = 0xf8 | (info.bitDepthLumaMinus8 & 0x07);
    header[18] = 0xf8 | (info.bitDepthChromaMinus8 & 0x07);
    header[19] = 0x00;
    header[20] = 0x00;
    header[21] = 0x0f; // constantFrameRate=0, numTemporalLayers=1, temporalIdNested=1, lengthSizeMinusOne=3
    header[22] = arrays.length;

    const parts = [header];
    for (let i = 0; i < arrays.length; i++) {
      const a = arrays[i];
      parts.push(
        new Uint8Array([
          0x80 | (a.type & 0x3f),
          0x00, 0x01,
          (a.nalu.byteLength >>> 8) & 0xff,
          a.nalu.byteLength & 0xff
        ]),
        a.nalu
      );
    }
    return box('hvcC', concatUint8Arrays(parts));
  }

  function buildVideoSampleEntry(codec, width, height, codecBox) {
    const entry = new Uint8Array(78);
    // 6 bytes reserved = 0, data_reference_index = 1
    writeU16(entry, 6, 1);
    writeU16(entry, 24, width);
    writeU16(entry, 26, height);
    writeU32(entry, 28, 0x00480000); // horizresolution 72 dpi
    writeU32(entry, 32, 0x00480000); // vertresolution 72 dpi
    writeU16(entry, 40, 1); // frame_count = 1
    writeU16(entry, 74, 0x0018); // depth = 24
    writeU16(entry, 76, 0xffff); // pre_defined = -1
    const tag = codec === 'hevc' ? 'hvc1' : 'avc1';
    return box(tag, entry, codecBox);
  }

  function buildMp4aSampleEntry(audioState) {
    const sampleRate = audioState.sampleRate || 44100;
    const channelCount = audioState.channelConfig || 2;
    const objType = audioState.audioObjectType || 2;
    const freqIdx = audioState.samplingFreqIndex !== undefined ? audioState.samplingFreqIndex : 4;

    const asc0 = ((objType & 0x1f) << 3) | ((freqIdx & 0x0e) >>> 1);
    const asc1 = ((freqIdx & 0x01) << 7) | ((channelCount & 0x0f) << 3);

    const esdsPayload = new Uint8Array([
      // ES_Descriptor tag (0x03)
      0x03, 0x19,
      0x00, 0x01, // ES_ID
      0x00,       // streamDependenceFlag / flags
      // DecoderConfigDescriptor tag (0x04)
      0x04, 0x11,
      0x40,       // objectTypeIndication: Audio ISO/IEC 14496-3 (AAC)
      0x15,       // streamType: AudioStream (5 << 2 | 1)
      0x00, 0x00, 0x00, // bufferSizeDB
      0x00, 0x01, 0xf4, 0x00, // maxBitrate (128kbps)
      0x00, 0x01, 0xf4, 0x00, // avgBitrate
      // DecoderSpecificInfo tag (0x05)
      0x05, 0x02,
      asc0, asc1,
      // SLConfigDescriptor tag (0x06)
      0x06, 0x01, 0x02
    ]);

    const esds = fullBox('esds', 0, 0, esdsPayload);
    const entry = new Uint8Array(28);
    writeU16(entry, 6, 1); // data_reference_index = 1
    writeU16(entry, 16, channelCount);
    writeU16(entry, 18, 16); // sampleSize = 16
    writeU32(entry, 24, (sampleRate << 16) >>> 0); // 16.16 fixed point

    return box('mp4a', entry, esds);
  }

  // ================== fMP4 Parser -> Trích xuất Samples về Classic MP4 ==================
  function iterBoxes(buf, start, end, callback) {
    let pos = start;
    while (pos + 8 <= end) {
      let size = readU32(buf, pos);
      const type = readFourCC(buf, pos + 4);
      let headerSize = 8;
      if (size === 1) {
        if (pos + 16 > end) break;
        size = readU64(buf, pos + 8);
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize || pos + size > end) break;
      callback(type, pos, pos + headerSize, pos + size, size);
      pos += size;
    }
  }

  function findFirstBox(buf, start, end, targetType) {
    let found = null;
    iterBoxes(buf, start, end, (type, boxStart, payloadStart, boxEnd) => {
      if (!found && type === targetType) {
        found = { boxStart, payloadStart, boxEnd };
      }
    });
    return found;
  }

  function parseFmp4Init(initBytes) {
    const moov = findFirstBox(initBytes, 0, initBytes.byteLength, 'moov');
    if (!moov) return null;

    const tracks = new Map();
    const trexDefaults = new Map();

    iterBoxes(initBytes, moov.payloadStart, moov.boxEnd, (type, bs, ps, be) => {
      if (type === 'mvex') {
        iterBoxes(initBytes, ps, be, (mType, _bs, mPs, mBe) => {
          if (mType === 'trex' && mPs + 24 <= mBe) {
            const trackId = readU32(initBytes, mPs + 4);
            trexDefaults.set(trackId, {
              descIndex: readU32(initBytes, mPs + 8),
              duration: readU32(initBytes, mPs + 12),
              size: readU32(initBytes, mPs + 16),
              flags: readU32(initBytes, mPs + 20)
            });
          }
        });
      } else if (type === 'trak') {
        let trackId = 0;
        let width = 0;
        let height = 0;
        let timescale = 90000;
        let handlerType = '';
        let stsdBox = null;

        iterBoxes(initBytes, ps, be, (tType, _tbs, tPs, tBe) => {
          if (tType === 'tkhd') {
            const ver = initBytes[tPs];
            if (ver === 1 && tPs + 96 <= tBe) {
              trackId = readU32(initBytes, tPs + 20);
              width = readU32(initBytes, tPs + 88) >>> 16;
              height = readU32(initBytes, tPs + 92) >>> 16;
            } else if (tPs + 84 <= tBe) {
              trackId = readU32(initBytes, tPs + 12);
              width = readU32(initBytes, tPs + 76) >>> 16;
              height = readU32(initBytes, tPs + 80) >>> 16;
            }
          } else if (tType === 'mdia') {
            iterBoxes(initBytes, tPs, tBe, (mType, _mbs, mPs, mBe) => {
              if (mType === 'mdhd') {
                const ver = initBytes[mPs];
                timescale = ver === 1 ? readU32(initBytes, mPs + 20) : readU32(initBytes, mPs + 12);
              } else if (mType === 'hdlr' && mPs + 12 <= mBe) {
                handlerType = readFourCC(initBytes, mPs + 8);
              } else if (mType === 'minf') {
                const stbl = findFirstBox(initBytes, mPs, mBe, 'stbl');
                if (stbl) {
                  const stsd = findFirstBox(initBytes, stbl.payloadStart, stbl.boxEnd, 'stsd');
                  if (stsd) {
                    stsdBox = initBytes.subarray(stsd.boxStart, stsd.boxEnd).slice();
                  }
                }
              }
            });
          }
        });

        if (trackId && stsdBox && (handlerType === 'vide' || handlerType === 'soun')) {
          tracks.set(trackId, {
            trackId,
            handlerType,
            timescale: timescale || 90000,
            width,
            height,
            stsdBox,
            samples: []
          });
        }
      }
    });

    for (const [trackId, trk] of tracks.entries()) {
      trk.trex = trexDefaults.get(trackId) || { descIndex: 1, duration: 0, size: 0, flags: 0 };
    }

    return tracks.size > 0 ? tracks : null;
  }

  function appendFmp4Segment(segBytes, trackMap) {
    let segMoofs = [];
    iterBoxes(segBytes, 0, segBytes.byteLength, (type, bs, ps, be) => {
      if (type === 'moof') {
        segMoofs.push({ boxStart: bs, payloadStart: ps, boxEnd: be });
      }
    });

    if (segMoofs.length === 0) return false;

    for (let m = 0; m < segMoofs.length; m++) {
      const moof = segMoofs[m];
      let mdatPayloadStart = -1;
      iterBoxes(segBytes, moof.boxEnd, segBytes.byteLength, (type, _bs, ps, _be) => {
        if (mdatPayloadStart === -1 && type === 'mdat') {
          mdatPayloadStart = ps;
        }
      });

      iterBoxes(segBytes, moof.payloadStart, moof.boxEnd, (type, _bs, ps, be) => {
        if (type !== 'traf') return;

        let trackId = 0;
        let baseDataOffset = moof.boxStart;
        let hasBaseDataOffset = false;
        let defaultDuration = 0;
        let defaultSize = 0;
        let defaultFlags = 0;
        let hasDefDuration = false;
        let hasDefSize = false;
        let hasDefFlags = false;
        let decodeTime = 0;
        let hasTfdt = false;

        const truns = [];

        iterBoxes(segBytes, ps, be, (cType, _cbs, cPs, cBe) => {
          if (cType === 'tfhd' && cPs + 8 <= cBe) {
            const flags = (segBytes[cPs + 1] << 16) | (segBytes[cPs + 2] << 8) | segBytes[cPs + 3];
            trackId = readU32(segBytes, cPs + 4);
            let off = cPs + 8;
            if (flags & 0x000001) {
              baseDataOffset = readU64(segBytes, off);
              hasBaseDataOffset = true;
              off += 8;
            }
            if (flags & 0x000002) off += 4; // sample_description_index
            if (flags & 0x000008) {
              defaultDuration = readU32(segBytes, off);
              hasDefDuration = true;
              off += 4;
            }
            if (flags & 0x000010) {
              defaultSize = readU32(segBytes, off);
              hasDefSize = true;
              off += 4;
            }
            if (flags & 0x000020) {
              defaultFlags = readU32(segBytes, off);
              hasDefFlags = true;
            }
          } else if (cType === 'tfdt' && cPs + 8 <= cBe) {
            const ver = segBytes[cPs];
            decodeTime = ver === 1 && cPs + 12 <= cBe ? readU64(segBytes, cPs + 4) : readU32(segBytes, cPs + 4);
            hasTfdt = true;
          } else if (cType === 'trun' && cPs + 8 <= cBe) {
            truns.push({ ps: cPs, be: cBe });
          }
        });

        const trk = trackMap.get(trackId);
        if (!trk) return;

        if (!hasDefDuration) defaultDuration = trk.trex.duration;
        if (!hasDefSize) defaultSize = trk.trex.size;
        if (!hasDefFlags) defaultFlags = trk.trex.flags;

        let runningCursor = hasBaseDataOffset ? baseDataOffset : mdatPayloadStart;
        let runningDts = hasTfdt
          ? decodeTime
          : (trk.samples.length > 0 ? trk.samples[trk.samples.length - 1].dts + trk.samples[trk.samples.length - 1].duration : 0);

        for (let t = 0; t < truns.length; t++) {
          const { ps: tPs, be: tBe } = truns[t];
          const trunVer = segBytes[tPs];
          const trunFlags = (segBytes[tPs + 1] << 16) | (segBytes[tPs + 2] << 8) | segBytes[tPs + 3];
          const sampleCount = readU32(segBytes, tPs + 4);
          let off = tPs + 8;

          if (trunFlags & 0x000001) {
            const dataOffset = readI32(segBytes, off);
            runningCursor = (hasBaseDataOffset ? baseDataOffset : moof.boxStart) + dataOffset;
            off += 4;
          }

          let firstSampleFlags = defaultFlags;
          let hasFirstFlags = false;
          if (trunFlags & 0x000004) {
            firstSampleFlags = readU32(segBytes, off);
            hasFirstFlags = true;
            off += 4;
          }

          for (let s = 0; s < sampleCount && off <= tBe; s++) {
            let dur = defaultDuration;
            let size = defaultSize;
            let sFlags = (s === 0 && hasFirstFlags) ? firstSampleFlags : defaultFlags;
            let ctsOffset = 0;

            if (trunFlags & 0x000100) {
              dur = readU32(segBytes, off);
              off += 4;
            }
            if (trunFlags & 0x000200) {
              size = readU32(segBytes, off);
              off += 4;
            }
            if (trunFlags & 0x000400) {
              sFlags = readU32(segBytes, off);
              off += 4;
            }
            if (trunFlags & 0x000800) {
              ctsOffset = trunVer === 0 ? readU32(segBytes, off) : readI32(segBytes, off);
              off += 4;
            }

            if (size > 0 && runningCursor >= 0 && runningCursor + size <= segBytes.byteLength) {
              const sampleData = segBytes.subarray(runningCursor, runningCursor + size).slice();
              const sampleDependsOn = (sFlags >>> 24) & 0x03;
              const isNonSync = ((sFlags & 0x00010000) !== 0) || (sampleDependsOn === 1);
              trk.samples.push({
                data: sampleData,
                dts: runningDts,
                pts: runningDts + ctsOffset,
                duration: dur > 0 ? dur : (defaultDuration || 1),
                ctsOffset,
                isKeyframe: !isNonSync
              });
            }
            runningCursor += size;
            runningDts += dur;
          }
        }
      });
    }

    return true;
  }

  // ================== Chuẩn hóa Timestamp & Build Classic MP4 ==================
  function normalizeVideoSamplesTiming(samples) {
    if (samples.length === 0) return { cttsShift: 0 };

    // Tính delta trung vị để làm fallback cho frame cuối hoặc frame lỗi
    const deltas = [];
    for (let i = 0; i < samples.length - 1; i++) {
      const d = Math.round(samples[i + 1].dts - samples[i].dts);
      if (d > 0 && d < TS_TIMESCALE * 5) {
        deltas.push(d);
      }
    }
    deltas.sort((a, b) => a - b);
    const medianDelta = deltas.length > 0 ? deltas[Math.floor(deltas.length / 2)] : 3000; // ~30fps @ 90kHz

    // Đảm bảo dts tăng nghiêm ngặt
    for (let i = 0; i < samples.length; i++) {
      samples[i].dts = Math.round(samples[i].dts);
      samples[i].pts = Math.round(samples[i].pts);
      if (i > 0 && samples[i].dts <= samples[i - 1].dts) {
        const diff = samples[i - 1].dts + medianDelta - samples[i].dts;
        samples[i].dts += diff;
        samples[i].pts += diff;
      }
    }

    let minCts = 0;
    for (let i = 0; i < samples.length; i++) {
      if (i < samples.length - 1) {
        const d = samples[i + 1].dts - samples[i].dts;
        samples[i].duration = d > 0 ? d : medianDelta;
      } else {
        samples[i].duration = samples[i].duration > 0 ? samples[i].duration : medianDelta;
      }
      const cts = samples[i].pts - samples[i].dts;
      samples[i].ctsOffset = cts;
      if (cts < minCts) minCts = cts;
    }

    // Dịch ctsOffset để >= 0 (dùng ctts v0 + edts/elst để tương thích 100% mọi player)
    const cttsShift = minCts < 0 ? -minCts : 0;
    if (cttsShift > 0) {
      for (let i = 0; i < samples.length; i++) {
        samples[i].ctsOffset += cttsShift;
      }
    }

    return { cttsShift };
  }

  function buildSttsPayload(samples) {
    const entries = [];
    for (let i = 0; i < samples.length; i++) {
      const dur = Math.max(1, Math.round(samples[i].duration));
      if (entries.length > 0 && entries[entries.length - 1].delta === dur) {
        entries[entries.length - 1].count++;
      } else {
        entries.push({ count: 1, delta: dur });
      }
    }
    const out = new Uint8Array(4 + entries.length * 8);
    writeU32(out, 0, entries.length);
    for (let i = 0; i < entries.length; i++) {
      writeU32(out, 4 + i * 8, entries[i].count);
      writeU32(out, 8 + i * 8, entries[i].delta);
    }
    return out;
  }

  function buildCttsBoxIfNeeded(samples) {
    let hasNonZero = false;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].ctsOffset !== 0) {
        hasNonZero = true;
        break;
      }
    }
    if (!hasNonZero) return null;

    const entries = [];
    for (let i = 0; i < samples.length; i++) {
      const off = Math.max(0, Math.round(samples[i].ctsOffset));
      if (entries.length > 0 && entries[entries.length - 1].offset === off) {
        entries[entries.length - 1].count++;
      } else {
        entries.push({ count: 1, offset: off });
      }
    }
    const out = new Uint8Array(4 + entries.length * 8);
    writeU32(out, 0, entries.length);
    for (let i = 0; i < entries.length; i++) {
      writeU32(out, 4 + i * 8, entries[i].count);
      writeU32(out, 8 + i * 8, entries[i].offset);
    }
    return fullBox('ctts', 0, 0, out);
  }

  function buildStssBoxIfNeeded(samples) {
    const syncIndices = [];
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].isKeyframe) {
        syncIndices.push(i + 1); // 1-based
      }
    }
    if (syncIndices.length === 0 || syncIndices.length === samples.length) {
      return null;
    }
    const out = new Uint8Array(4 + syncIndices.length * 4);
    writeU32(out, 0, syncIndices.length);
    for (let i = 0; i < syncIndices.length; i++) {
      writeU32(out, 4 + i * 4, syncIndices[i]);
    }
    return fullBox('stss', 0, 0, out);
  }

  function buildStszBox(samples) {
    const out = new Uint8Array(8 + samples.length * 4);
    writeU32(out, 0, 0); // variable sample size
    writeU32(out, 4, samples.length);
    for (let i = 0; i < samples.length; i++) {
      writeU32(out, 8 + i * 4, samples[i].data.byteLength);
    }
    return fullBox('stsz', 0, 0, out);
  }

  function buildStscBox(chunks) {
    const entries = [];
    for (let i = 0; i < chunks.length; i++) {
      const spc = chunks[i].sampleCount;
      if (entries.length === 0 || entries[entries.length - 1].samplesPerChunk !== spc) {
        entries.push({ firstChunk: i + 1, samplesPerChunk: spc, descIndex: 1 });
      }
    }
    const out = new Uint8Array(4 + entries.length * 12);
    writeU32(out, 0, entries.length);
    for (let i = 0; i < entries.length; i++) {
      const base = 4 + i * 12;
      writeU32(out, base, entries[i].firstChunk);
      writeU32(out, base + 4, entries[i].samplesPerChunk);
      writeU32(out, base + 8, entries[i].descIndex);
    }
    return fullBox('stsc', 0, 0, out);
  }

  function buildElstBox(movieTimescale, trackTimescale, totalMediaDuration, mediaStartTime, delayMovieTicks) {
    const entries = [];
    if (delayMovieTicks > 0) {
      entries.push({
        segmentDuration: delayMovieTicks,
        mediaTime: -1,
        mediaRate: 1
      });
    }
    const activeMovieDuration = Math.max(1, Math.round((totalMediaDuration / trackTimescale) * movieTimescale));
    entries.push({
      segmentDuration: activeMovieDuration,
      mediaTime: mediaStartTime,
      mediaRate: 1
    });

    const use64 = entries.some((e) => e.segmentDuration > 0xffffffff || e.mediaTime > 0x7fffffff);
    const entrySize = use64 ? 20 : 12;
    const payload = new Uint8Array(4 + entries.length * entrySize);
    writeU32(payload, 0, entries.length);
    let off = 4;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (use64) {
        writeU64(payload, off, e.segmentDuration);
        if (e.mediaTime < 0) {
          writeU32(payload, off + 8, 0xffffffff);
          writeU32(payload, off + 12, 0xffffffff);
        } else {
          writeU64(payload, off + 8, e.mediaTime);
        }
        writeU16(payload, off + 16, e.mediaRate);
        writeU16(payload, off + 18, 0);
      } else {
        writeU32(payload, off, e.segmentDuration);
        writeU32(payload, off + 4, e.mediaTime < 0 ? 0xffffffff : (e.mediaTime >>> 0));
        writeU16(payload, off + 8, e.mediaRate);
        writeU16(payload, off + 10, 0);
      }
      off += entrySize;
    }
    return box('edts', fullBox('elst', use64 ? 1 : 0, 0, payload));
  }

  function groupSamplesIntoChunks(track, trackKey, chunkTargetDurationTicks) {
    const chunks = [];
    const samples = track.samples;
    if (samples.length === 0) return chunks;

    let i = 0;
    while (i < samples.length) {
      const startSample = samples[i];
      let durSum = 0;
      let count = 0;
      const parts = [];
      let byteSize = 0;

      while (i < samples.length && (count === 0 || durSum < chunkTargetDurationTicks)) {
        const s = samples[i];
        parts.push(s.data);
        byteSize += s.data.byteLength;
        durSum += s.duration;
        count++;
        i++;
      }

      const chunkBuf = parts.length === 1 ? parts[0] : concatUint8Arrays(parts);
      chunks.push({
        trackKey,
        startTimeSec: startSample.dts / track.timescale,
        sampleCount: count,
        data: chunkBuf,
        byteSize,
        fileOffset: 0
      });
    }
    return chunks;
  }

  function buildTrackBox(track, trackChunks, movieTimescale, use64BitOffsets) {
    const isVideo = track.type === 'vide';
    const totalDuration = track.samples.reduce((sum, s) => sum + Math.max(1, Math.round(s.duration)), 0);
    const movieDuration = Math.max(1, Math.round((totalDuration / track.timescale) * movieTimescale));

    // tkhd
    const use64Tkhd = movieDuration > 0xffffffff;
    const tkhdPayload = new Uint8Array(use64Tkhd ? 92 : 80);
    let p = 0;
    if (use64Tkhd) {
      p += 16; // creation + mod time
      writeU32(tkhdPayload, p, track.trackId); p += 4;
      p += 4; // reserved
      writeU64(tkhdPayload, p, movieDuration); p += 8;
    } else {
      p += 8; // creation + mod time
      writeU32(tkhdPayload, p, track.trackId); p += 4;
      p += 4; // reserved
      writeU32(tkhdPayload, p, movieDuration); p += 4;
    }
    p += 8; // reserved
    writeU16(tkhdPayload, p, 0); p += 2; // layer
    writeU16(tkhdPayload, p, isVideo ? 0 : 1); p += 2; // alternate_group
    writeU16(tkhdPayload, p, isVideo ? 0 : 0x0100); p += 2; // volume
    p += 2; // reserved
    // unity matrix
    writeU32(tkhdPayload, p, 0x00010000);
    writeU32(tkhdPayload, p + 16, 0x00010000);
    writeU32(tkhdPayload, p + 32, 0x40000000);
    p += 36;
    if (isVideo) {
      writeU32(tkhdPayload, p, (track.width << 16) >>> 0);
      writeU32(tkhdPayload, p + 4, (track.height << 16) >>> 0);
    }
    const tkhd = fullBox('tkhd', use64Tkhd ? 1 : 0, 0x000003, tkhdPayload);

    // mdhd
    const use64Mdhd = totalDuration > 0xffffffff;
    const mdhdPayload = new Uint8Array(use64Mdhd ? 32 : 20);
    if (use64Mdhd) {
      writeU32(mdhdPayload, 16, track.timescale);
      writeU64(mdhdPayload, 20, totalDuration);
      writeU16(mdhdPayload, 28, 0x55c4); // und
    } else {
      writeU32(mdhdPayload, 8, track.timescale);
      writeU32(mdhdPayload, 12, totalDuration);
      writeU16(mdhdPayload, 16, 0x55c4); // und
    }
    const mdhd = fullBox('mdhd', use64Mdhd ? 1 : 0, 0, mdhdPayload);

    // hdlr
    const hdlrBody = new Uint8Array(20 + 13);
    const handlerStr = isVideo ? 'vide' : 'soun';
    for (let i = 0; i < 4; i++) hdlrBody[4 + i] = handlerStr.charCodeAt(i);
    const hdlrName = strBytes(isVideo ? 'VideoHandler\0' : 'SoundHandler\0');
    hdlrBody.set(hdlrName, 20);
    const hdlr = fullBox('hdlr', 0, 0, hdlrBody);

    // vmhd / smhd
    const mediaHeader = isVideo
      ? fullBox('vmhd', 0, 1, new Uint8Array(8))
      : fullBox('smhd', 0, 0, new Uint8Array(4));

    // dinf -> dref
    const urlBox = fullBox('url ', 0, 1);
    const drefPayload = new Uint8Array(4 + urlBox.byteLength);
    writeU32(drefPayload, 0, 1);
    drefPayload.set(urlBox, 4);
    const dinf = box('dinf', fullBox('dref', 0, 0, drefPayload));

    // stbl
    const stts = fullBox('stts', 0, 0, buildSttsPayload(track.samples));
    const ctts = isVideo ? buildCttsBoxIfNeeded(track.samples) : null;
    const stss = isVideo ? buildStssBoxIfNeeded(track.samples) : null;
    const stsc = buildStscBox(trackChunks);
    const stsz = buildStszBox(track.samples);

    const chunkCount = trackChunks.length;
    let offsetBox;
    if (use64BitOffsets) {
      const co64Payload = new Uint8Array(4 + chunkCount * 8);
      writeU32(co64Payload, 0, chunkCount);
      for (let i = 0; i < chunkCount; i++) {
        writeU64(co64Payload, 4 + i * 8, trackChunks[i].fileOffset);
      }
      offsetBox = fullBox('co64', 0, 0, co64Payload);
    } else {
      const stcoPayload = new Uint8Array(4 + chunkCount * 4);
      writeU32(stcoPayload, 0, chunkCount);
      for (let i = 0; i < chunkCount; i++) {
        writeU32(stcoPayload, 4 + i * 4, trackChunks[i].fileOffset);
      }
      offsetBox = fullBox('stco', 0, 0, stcoPayload);
    }

    const stblChildren = [track.stsdBox, stts];
    if (ctts) stblChildren.push(ctts);
    if (stss) stblChildren.push(stss);
    stblChildren.push(stsc, stsz, offsetBox);
    const stbl = box('stbl', ...stblChildren);

    const minf = box('minf', mediaHeader, dinf, stbl);
    const mdia = box('mdia', mdhd, hdlr, minf);

    const trakChildren = [tkhd];
    if (track.cttsShift > 0 || track.delayMovieTicks > 0) {
      trakChildren.push(
        buildElstBox(
          movieTimescale,
          track.timescale,
          totalDuration,
          track.cttsShift || 0,
          track.delayMovieTicks || 0
        )
      );
    }
    trakChildren.push(mdia);
    return box('trak', ...trakChildren);
  }

  function assembleClassicMp4(tracks, compatibleBrand) {
    const movieTimescale = 1000;

    // Nhóm các sample thành chunk ~0.5 giây rồi trộn xen kẽ theo thời gian
    const allChunks = [];
    const trackChunksMap = new Map();
    for (let i = 0; i < tracks.length; i++) {
      const trk = tracks[i];
      const chunks = groupSamplesIntoChunks(trk, trk.trackId, Math.round(trk.timescale * 0.5));
      trackChunksMap.set(trk.trackId, chunks);
      for (let c = 0; c < chunks.length; c++) {
        allChunks.push(chunks[c]);
      }
    }

    allChunks.sort((a, b) => a.startTimeSec - b.startTimeSec || a.trackKey - b.trackKey);

    let totalMdatPayloadBytes = 0;
    for (let i = 0; i < allChunks.length; i++) {
      totalMdatPayloadBytes += allChunks[i].byteSize;
    }

    const ftyp = box(
      'ftyp',
      strBytes('isom'),
      new Uint8Array([0x00, 0x00, 0x02, 0x00]),
      strBytes('isom'),
      strBytes('iso2'),
      strBytes(compatibleBrand || 'avc1'),
      strBytes('mp41')
    );

    // Tính movie duration tối đa
    let maxMovieDuration = 1;
    for (let i = 0; i < tracks.length; i++) {
      const trk = tracks[i];
      const totalDur = trk.samples.reduce((sum, s) => sum + Math.max(1, Math.round(s.duration)), 0);
      const mDur = Math.round((totalDur / trk.timescale) * movieTimescale) + (trk.delayMovieTicks || 0);
      if (mDur > maxMovieDuration) maxMovieDuration = mDur;
    }

    const use64Mvhd = maxMovieDuration > 0xffffffff;
    const mvhdPayload = new Uint8Array(use64Mvhd ? 108 : 96);
    if (use64Mvhd) {
      writeU32(mvhdPayload, 16, movieTimescale);
      writeU64(mvhdPayload, 20, maxMovieDuration);
      writeU32(mvhdPayload, 28, 0x00010000);
      writeU16(mvhdPayload, 32, 0x0100);
      writeU32(mvhdPayload, 44, 0x00010000);
      writeU32(mvhdPayload, 60, 0x00010000);
      writeU32(mvhdPayload, 76, 0x40000000);
      writeU32(mvhdPayload, 104, tracks.length + 1);
    } else {
      writeU32(mvhdPayload, 8, movieTimescale);
      writeU32(mvhdPayload, 12, maxMovieDuration);
      writeU32(mvhdPayload, 16, 0x00010000);
      writeU16(mvhdPayload, 20, 0x0100);
      writeU32(mvhdPayload, 32, 0x00010000);
      writeU32(mvhdPayload, 48, 0x00010000);
      writeU32(mvhdPayload, 64, 0x40000000);
      writeU32(mvhdPayload, 92, tracks.length + 1);
    }
    const mvhd = fullBox('mvhd', use64Mvhd ? 1 : 0, 0, mvhdPayload);

    // Ước lượng dùng co64 hay stco trước khi điền chunk offset
    const use64BitOffsets = totalMdatPayloadBytes + 1024 * 1024 * 16 > 0xffffffff;
    const use64MdatHeader = totalMdatPayloadBytes + 8 > 0xffffffff;
    const mdatHeaderSize = use64MdatHeader ? 16 : 8;

    // Pass 1: build moov giả để đo chính xác kích thước moov
    const dummyTraks = tracks.map((t) =>
      buildTrackBox(t, trackChunksMap.get(t.trackId), movieTimescale, use64BitOffsets)
    );
    const dummyMoov = box('moov', mvhd, ...dummyTraks);
    const mdatDataStart = ftyp.byteLength + dummyMoov.byteLength + mdatHeaderSize;

    // Điền offset tuyệt đối cho từng chunk
    let cursor = mdatDataStart;
    for (let i = 0; i < allChunks.length; i++) {
      allChunks[i].fileOffset = cursor;
      cursor += allChunks[i].byteSize;
    }

    // Pass 2: build moov thật với offset chính xác
    const finalTraks = tracks.map((t) =>
      buildTrackBox(t, trackChunksMap.get(t.trackId), movieTimescale, use64BitOffsets)
    );
    const finalMoov = box('moov', mvhd, ...finalTraks);

    // Build mdat header
    let mdatHeader;
    if (use64MdatHeader) {
      mdatHeader = new Uint8Array(16);
      writeU32(mdatHeader, 0, 1);
      mdatHeader[4] = 0x6d; mdatHeader[5] = 0x64; mdatHeader[6] = 0x61; mdatHeader[7] = 0x74;
      writeU64(mdatHeader, 8, totalMdatPayloadBytes + 16);
    } else {
      mdatHeader = new Uint8Array(8);
      writeU32(mdatHeader, 0, totalMdatPayloadBytes + 8);
      mdatHeader[4] = 0x6d; mdatHeader[5] = 0x64; mdatHeader[6] = 0x61; mdatHeader[7] = 0x74;
    }

    const parts = [ftyp, finalMoov, mdatHeader];
    for (let i = 0; i < allChunks.length; i++) {
      parts.push(allChunks[i].data);
    }

    return parts;
  }

  // ================== API chính cho MPEG-TS -> Classic MP4 ==================
  function transmuxTsSegmentsToMp4(videoSegments, audioSegments) {
    const sharedState = {
      pmtPid: -1,
      videoPid: -1,
      audioPid: -1,
      videoCodec: 'avc',
      audioCodec: 'aac',
      lastRawVideoDts: null,
      lastRawAudioPts: null,
      videoState: { vps: null, sps: null, pps: null },
      audioState: {
        configured: false,
        audioObjectType: 2,
        samplingFreqIndex: 4,
        sampleRate: 44100,
        channelConfig: 2
      }
    };

    const allVideoSamples = [];
    const allAudioSamples = [];

    let videoTimeOffset = 0;
    let prevVideoEndDts = 0;
    let firstGlobalTimestamp = null;

    let audioTimeOffset = 0;
    let prevAudioEndPts = 0;
    let firstAudioRawPts = null;

    for (let segIdx = 0; segIdx < videoSegments.length; segIdx++) {
      const seg = videoSegments[segIdx];
      const bytes = seg.data instanceof Uint8Array ? seg.data : new Uint8Array(seg.data);
      const demuxed = demuxTsSegment(bytes, sharedState);
      if (!demuxed) continue;

      const vSamples = demuxed.videoSamples;
      const aSamples = demuxed.audioSamples;

      // Tính mốc thời gian gốc toàn cục từ segment đầu tiên
      if (firstGlobalTimestamp === null) {
        const candV = vSamples.length > 0 ? vSamples[0].dts : Infinity;
        const candA = aSamples.length > 0 ? aSamples[0].pts90k : Infinity;
        const minFirst = Math.min(candV, candA);
        if (Number.isFinite(minFirst)) {
          firstGlobalTimestamp = minFirst;
          videoTimeOffset = -firstGlobalTimestamp;
          audioTimeOffset = -firstGlobalTimestamp;
        }
      }

      // Xử lý Discontinuity hoặc PTS reset giữa các segment
      if (vSamples.length > 0) {
        const firstRawDts = vSamples[0].dts;
        if (allVideoSamples.length > 0) {
          let candidateDts = firstRawDts + videoTimeOffset;
          // Rollover 33-bit
          if (!seg.discontinuity && candidateDts < prevVideoEndDts - TS_CLOCK_WRAP / 2) {
            videoTimeOffset += TS_CLOCK_WRAP;
            candidateDts = firstRawDts + videoTimeOffset;
          }
          // Discontinuity hoặc nhảy lùi > 1s hoặc nhảy tới bất thường > 30s
          if (
            seg.discontinuity ||
            candidateDts < prevVideoEndDts - TS_TIMESCALE ||
            candidateDts > prevVideoEndDts + TS_TIMESCALE * 30
          ) {
            videoTimeOffset = prevVideoEndDts - firstRawDts;
            if (aSamples.length > 0) {
              audioTimeOffset = prevAudioEndPts > 0
                ? prevAudioEndPts - aSamples[0].pts90k
                : prevVideoEndDts - aSamples[0].pts90k;
            }
          }
        }

        let segMaxDts = 0;
        const segDeltas = [];
        for (let i = 0; i < vSamples.length; i++) {
          const s = vSamples[i];
          const adjDts = s.dts + videoTimeOffset;
          const adjPts = s.pts + videoTimeOffset;
          if (i > 0) {
            const d = adjDts - vSamples[i - 1].dts;
            if (d > 0 && d < TS_TIMESCALE * 5) segDeltas.push(d);
          }
          s.dts = adjDts;
          s.pts = adjPts;
          allVideoSamples.push(s);
          segMaxDts = adjDts;
        }
        const estSegLastDelta = segDeltas.length > 0
          ? segDeltas[Math.floor(segDeltas.length / 2)]
          : 3000;
        prevVideoEndDts = segMaxDts + estSegLastDelta;
      }

      if (aSamples.length > 0) {
        const firstRawPts = aSamples[0].pts90k;
        if (firstAudioRawPts === null) firstAudioRawPts = firstRawPts;

        if (allAudioSamples.length > 0) {
          let candidatePts = firstRawPts + audioTimeOffset;
          if (!seg.discontinuity && candidatePts < prevAudioEndPts - TS_CLOCK_WRAP / 2) {
            audioTimeOffset += TS_CLOCK_WRAP;
            candidatePts = firstRawPts + audioTimeOffset;
          }
          if (
            seg.discontinuity ||
            candidatePts < prevAudioEndPts - TS_TIMESCALE ||
            candidatePts > prevAudioEndPts + TS_TIMESCALE * 30
          ) {
            audioTimeOffset = prevAudioEndPts - firstRawPts;
          }
        }

        const sampleRate = sharedState.audioState.sampleRate || 44100;
        const frameDur90k = (1024 * TS_TIMESCALE) / sampleRate;
        for (let i = 0; i < aSamples.length; i++) {
          const a = aSamples[i];
          a.pts90k = a.pts90k + audioTimeOffset;
          allAudioSamples.push(a);
          prevAudioEndPts = a.pts90k + frameDur90k;
        }
      }
    }

    // Nếu có audioSegments tách riêng (từ #EXT-X-MEDIA:TYPE=AUDIO), demux riêng
    if (audioSegments && audioSegments.length > 0 && allAudioSamples.length === 0) {
      const sepAudioSamples = demuxSeparateAudioSegments(audioSegments, sharedState.audioState);
      for (let i = 0; i < sepAudioSamples.length; i++) {
        allAudioSamples.push(sepAudioSamples[i]);
      }
    }

    if (allVideoSamples.length === 0) {
      return null;
    }

    // Đảm bảo có ít nhất 1 keyframe (fallback nếu encoder không set NAL type 5)
    if (!allVideoSamples.some((s) => s.isKeyframe)) {
      allVideoSamples[0].isKeyframe = true;
    }

    const { cttsShift } = normalizeVideoSamplesTiming(allVideoSamples);

    const tracks = [];
    let compatBrand = 'avc1';

    if (sharedState.videoCodec === 'hevc' && sharedState.videoState.sps && sharedState.videoState.pps) {
      compatBrand = 'hvc1';
      const hevcInfo = parseHevcSps(sharedState.videoState.sps);
      const hvcC = buildHvcCBox(
        sharedState.videoState.vps,
        sharedState.videoState.sps,
        sharedState.videoState.pps,
        hevcInfo
      );
      const sampleEntry = buildVideoSampleEntry('hevc', hevcInfo.width, hevcInfo.height, hvcC);
      const stsdPayload = new Uint8Array(4 + sampleEntry.byteLength);
      writeU32(stsdPayload, 0, 1);
      stsdPayload.set(sampleEntry, 4);

      tracks.push({
        trackId: 1,
        type: 'vide',
        timescale: TS_TIMESCALE,
        width: hevcInfo.width,
        height: hevcInfo.height,
        stsdBox: fullBox('stsd', 0, 0, stsdPayload),
        samples: allVideoSamples,
        cttsShift,
        delayMovieTicks: 0
      });
    } else if (sharedState.videoState.sps && sharedState.videoState.pps) {
      const spsInfo = parseH264Sps(sharedState.videoState.sps);
      const avcC = buildAvcCBox(sharedState.videoState.sps, sharedState.videoState.pps, spsInfo);
      const sampleEntry = buildVideoSampleEntry('avc', spsInfo.width, spsInfo.height, avcC);
      const stsdPayload = new Uint8Array(4 + sampleEntry.byteLength);
      writeU32(stsdPayload, 0, 1);
      stsdPayload.set(sampleEntry, 4);

      tracks.push({
        trackId: 1,
        type: 'vide',
        timescale: TS_TIMESCALE,
        width: spsInfo.width,
        height: spsInfo.height,
        stsdBox: fullBox('stsd', 0, 0, stsdPayload),
        samples: allVideoSamples,
        cttsShift,
        delayMovieTicks: 0
      });
    } else {
      return null;
    }

    if (allAudioSamples.length > 0 && sharedState.audioState.configured) {
      const sampleRate = sharedState.audioState.sampleRate || 44100;
      const audioSamplesNorm = [];
      let runningSampleTick = 0;

      for (let i = 0; i < allAudioSamples.length; i++) {
        const a = allAudioSamples[i];
        audioSamplesNorm.push({
          data: a.data,
          dts: runningSampleTick,
          pts: runningSampleTick,
          duration: 1024,
          ctsOffset: 0,
          isKeyframe: true
        });
        runningSampleTick += 1024;
      }

      // Đồng bộ offset đầu giữa video & audio nếu audio bắt đầu trễ hơn video
      const vStart90k = allVideoSamples[0].dts;
      const aStart90k = allAudioSamples[0].pts90k;
      const diffMs = Math.round(((aStart90k - vStart90k) / TS_TIMESCALE) * 1000);
      let audioDelayMovieTicks = 0;
      if (diffMs > 20 && diffMs < 10000) {
        audioDelayMovieTicks = diffMs;
      } else if (diffMs < -20 && diffMs > -10000) {
        tracks[0].delayMovieTicks = -diffMs;
      }

      const mp4aEntry = buildMp4aSampleEntry(sharedState.audioState);
      const audioStsdPayload = new Uint8Array(4 + mp4aEntry.byteLength);
      writeU32(audioStsdPayload, 0, 1);
      audioStsdPayload.set(mp4aEntry, 4);

      tracks.push({
        trackId: 2,
        type: 'soun',
        timescale: sampleRate,
        width: 0,
        height: 0,
        stsdBox: fullBox('stsd', 0, 0, audioStsdPayload),
        samples: audioSamplesNorm,
        cttsShift: 0,
        delayMovieTicks: audioDelayMovieTicks
      });
    }

    return assembleClassicMp4(tracks, compatBrand);
  }

  function demuxSeparateAudioSegments(audioSegments, audioStateOut) {
    const out = [];
    const tsAudioState = {
      pmtPid: -1,
      videoPid: -1,
      audioPid: -1,
      videoCodec: 'avc',
      audioCodec: 'aac',
      lastRawVideoDts: null,
      lastRawAudioPts: null,
      videoState: { vps: null, sps: null, pps: null },
      audioState: audioStateOut
    };

    for (let i = 0; i < audioSegments.length; i++) {
      const bytes = audioSegments[i].data instanceof Uint8Array
        ? audioSegments[i].data
        : new Uint8Array(audioSegments[i].data);
      const layout = findTsPacketLayout(bytes);
      if (layout) {
        const res = demuxTsSegment(bytes, tsAudioState);
        if (res && res.audioSamples.length > 0) {
          for (let j = 0; j < res.audioSamples.length; j++) {
            out.push(res.audioSamples[j]);
          }
        }
      } else {
        // Raw ADTS (.aac)
        const frames = parseAdtsFrames(bytes, out.length * 1920, audioStateOut);
        for (let j = 0; j < frames.length; j++) {
          out.push(frames[j]);
        }
      }
    }
    return out;
  }

  // ================== API cho fMP4 -> Classic MP4 ==================
  function remuxFmp4ToClassicMp4(initChunk, videoSegments, audioInitChunk, audioSegments) {
    const initBytes = initChunk instanceof Uint8Array ? initChunk : new Uint8Array(initChunk);
    const trackMap = parseFmp4Init(initBytes);
    if (!trackMap) return null;

    for (let i = 0; i < videoSegments.length; i++) {
      const segBytes = videoSegments[i].data instanceof Uint8Array
        ? videoSegments[i].data
        : new Uint8Array(videoSegments[i].data);
      appendFmp4Segment(segBytes, trackMap);
    }

    const finalTracks = [];
    let nextTrackId = 1;
    for (const trk of trackMap.values()) {
      if (trk.samples.length === 0) continue;

      if (trk.handlerType === 'vide') {
        const { cttsShift } = normalizeVideoSamplesTimingForFmp4(trk.samples);
        if (!trk.samples.some((s) => s.isKeyframe)) {
          trk.samples[0].isKeyframe = true;
        }
        finalTracks.push({
          trackId: nextTrackId++,
          type: 'vide',
          timescale: trk.timescale,
          width: trk.width || 1920,
          height: trk.height || 1080,
          stsdBox: trk.stsdBox,
          samples: trk.samples,
          cttsShift,
          delayMovieTicks: 0
        });
      } else if (trk.handlerType === 'soun') {
        // Chuẩn hóa audio sample dts tăng liên tục
        let running = 0;
        for (let s = 0; s < trk.samples.length; s++) {
          trk.samples[s].dts = running;
          trk.samples[s].pts = running;
          trk.samples[s].ctsOffset = 0;
          trk.samples[s].isKeyframe = true;
          running += trk.samples[s].duration;
        }
        finalTracks.push({
          trackId: nextTrackId++,
          type: 'soun',
          timescale: trk.timescale,
          width: 0,
          height: 0,
          stsdBox: trk.stsdBox,
          samples: trk.samples,
          cttsShift: 0,
          delayMovieTicks: 0
        });
      }
    }

    // Nếu có audio track fMP4 tách riêng
    if (audioInitChunk && audioSegments && audioSegments.length > 0 && !finalTracks.some((t) => t.type === 'soun')) {
      const aInitBytes = audioInitChunk instanceof Uint8Array ? audioInitChunk : new Uint8Array(audioInitChunk);
      const aMap = parseFmp4Init(aInitBytes);
      if (aMap) {
        for (let i = 0; i < audioSegments.length; i++) {
          const segBytes = audioSegments[i].data instanceof Uint8Array
            ? audioSegments[i].data
            : new Uint8Array(audioSegments[i].data);
          appendFmp4Segment(segBytes, aMap);
        }
        for (const aTrk of aMap.values()) {
          if (aTrk.handlerType === 'soun' && aTrk.samples.length > 0) {
            let running = 0;
            for (let s = 0; s < aTrk.samples.length; s++) {
              aTrk.samples[s].dts = running;
              aTrk.samples[s].pts = running;
              aTrk.samples[s].ctsOffset = 0;
              aTrk.samples[s].isKeyframe = true;
              running += aTrk.samples[s].duration;
            }
            finalTracks.push({
              trackId: nextTrackId++,
              type: 'soun',
              timescale: aTrk.timescale,
              width: 0,
              height: 0,
              stsdBox: aTrk.stsdBox,
              samples: aTrk.samples,
              cttsShift: 0,
              delayMovieTicks: 0
            });
            break;
          }
        }
      }
    }

    if (finalTracks.length === 0) return null;
    return assembleClassicMp4(finalTracks, 'avc1');
  }

  function normalizeVideoSamplesTimingForFmp4(samples) {
    if (samples.length === 0) return { cttsShift: 0 };
    let minCts = 0;
    let runningDts = 0;
    for (let i = 0; i < samples.length; i++) {
      samples[i].dts = runningDts;
      samples[i].duration = Math.max(1, Math.round(samples[i].duration));
      runningDts += samples[i].duration;
      if (samples[i].ctsOffset < minCts) minCts = samples[i].ctsOffset;
    }
    const cttsShift = minCts < 0 ? -minCts : 0;
    if (cttsShift > 0) {
      for (let i = 0; i < samples.length; i++) {
        samples[i].ctsOffset += cttsShift;
      }
    }
    return { cttsShift };
  }

  // ================== Giải mã AES-128 HLS ==================
  async function decryptAes128(dataBuffer, keyBytes, mediaSequence) {
    let ivBytes;
    if (keyBytes.iv && keyBytes.iv.byteLength === 16) {
      ivBytes = keyBytes.iv;
    } else {
      ivBytes = new Uint8Array(16);
      writeU32(ivBytes, 12, mediaSequence >>> 0);
    }

    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBytes.rawKey,
      { name: 'AES-CBC' },
      false,
      ['decrypt']
    );

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-CBC', iv: ivBytes },
      cryptoKey,
      dataBuffer
    );
    return new Uint8Array(decrypted);
  }

  // ================== Điểm vào chính: Chuyển mảng phân đoạn -> Blob Parts MP4 ==================
  function transmuxToMp4Parts({ initChunk, videoSegments, audioInitChunk, audioSegments }) {
    // Trường hợp 1: fMP4 có init segment
    if (initChunk && initChunk.byteLength > 0) {
      const remuxed = remuxFmp4ToClassicMp4(initChunk, videoSegments, audioInitChunk, audioSegments);
      if (remuxed && remuxed.length > 0) {
        return {
          parts: remuxed,
          mimeType: 'video/mp4',
          extension: '.mp4',
          mode: 'fmp4-remux'
        };
      }
      // Fallback ghép fMP4 thô nếu không parse được atom
      const rawParts = [initChunk];
      for (let i = 0; i < videoSegments.length; i++) {
        rawParts.push(videoSegments[i].data);
      }
      return {
        parts: rawParts,
        mimeType: 'video/mp4',
        extension: '.mp4',
        mode: 'fmp4-raw'
      };
    }

    // Trường hợp 2: Kiểm tra MPEG-TS
    if (videoSegments.length > 0) {
      const firstBytes = videoSegments[0].data instanceof Uint8Array
        ? videoSegments[0].data
        : new Uint8Array(videoSegments[0].data);

      if (findTsPacketLayout(firstBytes)) {
        const transmuxed = transmuxTsSegmentsToMp4(videoSegments, audioSegments);
        if (transmuxed && transmuxed.length > 0) {
          return {
            parts: transmuxed,
            mimeType: 'video/mp4',
            extension: '.mp4',
            mode: 'ts-transmux'
          };
        }
        // Fallback giữ nguyên đuôi .ts nếu gặp codec không hỗ trợ (tránh đổi đuôi giả .mp4)
        return {
          parts: videoSegments.map((s) => s.data),
          mimeType: 'video/mp2t',
          extension: '.ts',
          mode: 'ts-raw'
        };
      }
    }

    // Trường hợp 3: Đã là MP4 hoặc container khác
    return {
      parts: videoSegments.map((s) => s.data),
      mimeType: 'video/mp4',
      extension: '.mp4',
      mode: 'raw-passthrough'
    };
  }

  root.MP4Muxer = {
    transmuxToMp4Parts,
    transmuxTsSegmentsToMp4,
    remuxFmp4ToClassicMp4,
    decryptAes128,
    parseH264Sps,
    parseHevcSps,
    findTsPacketLayout
  };
})(typeof self !== 'undefined' ? self : globalThis);
