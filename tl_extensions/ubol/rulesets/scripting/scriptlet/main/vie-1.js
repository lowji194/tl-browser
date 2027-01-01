/*******************************************************************************

    uBlock Origin Lite - a comprehensive, MV3-compliant content blocker
    Copyright (C) 2014-present Raymond Hill

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

    Home: https://github.com/gorhill/uBlock

*/

// ruleset: vie-1

// Important!
// Isolate from global scope

// Start of local scope
(function uBOL_scriptlets($SECRET_ID$) {

/******************************************************************************/

const scriptletGlobals = self[$SECRET_ID$];

if ( scriptletGlobals.origins.length === 0 ) { return; }

/******************************************************************************/

const $hasHostnames$ = true;
const $hasEntities$ = false;
const $hasAncestors$ = false;
const $hasRegexes$ = false;

/******************************************************************************/

const todo = new Set();

if ( $hasHostnames$ ) {
    const scriptletHostnames = /* 140 */ ["aoe.vn","genk.vn","soha.vn","cafef.vn","gamek.vn","hh2d.top","znews.vn","zpic.org","18tube.uk","hhtq5.vip","kenh14.vn","plcdn.xyz","qmhv3.one","viet69.be","vndoc.com","xem20.net","xfast.sbs","afamily.vn","baomoi.com","buomtv.biz","cap3.video","gocmod.com","javhd.shop","laodong.vn","onflix.lat","pxhero.net","qmanga.art","qmh.garden","quykhu.com","rophimz.cv","tekora.fun","tram3d.com","tram3d.mom","tuoitre.vn","xnhau.plus","clipphot.co","comong.info","fcloud.live","giavang.net","hhvsub1.com","lxmanga.top","misskon.com","motphimz.to","phimhdc.com","phimmoic.vc","qmhsex.guru","rphang.fund","sachmoi.net","streamc.xyz","tophim.pics","tram3d.skin","vailonxx.me","viet69vn.at","vinaurl.net","yanhh3d.now","a.kvp726.com","abysscdn.com","anime47.best","checkscam.vn","cliphubs.com","giovang.guru","javtiful.com","lrepacks.net","motchillw.ac","ombak700.org","sayhentai.cx","sexdiaryx.to","thanhnien.vn","truyenvn.sbs","www.asu.baby","x.chinav.sex","animesub.site","beatvn.online","haysexvn.shop","hentaibox.top","hentaivkl.pro","phim18hd.site","phimsex9x.com","quatvn.stream","sexviet88.cam","subnhanh.plus","truyen247.pro","vevocloud.com","cdn.codexa.fun","cunghocvui.com","ftscontent.com","gaisexhihi.pro","hopphim.online","ios.codevn.net","laophatgia.fit","moontruyen.com","phimchill.life","player-cdn.com","playhydrax.com","sex.javnong.cc","sexmupxinh.net","thefaplive.com","trumtruyen.xyz","truyenqqko.com","umetruyenz.org","animehay17.site","cliphot69.study","damconuong.help","freetube.com.mx","lottedira.store","mv.phimmoiaz.cc","nettruyenar.com","truyenfull.live","truyensextv.com","viet69hayz.pics","www.iosviet.com","hoctot.hocmai.vn","linkneverdie.net","linkneverdie.top","luottruyen22.com","mv.phimbathu.one","ww6.motphimy.com","www.gvnvh18z.com","xemphimsex9x.com","animevietsub.zone","demo.14412882.com","linkneverdie2.com","mv.dailyphimz.com","phimsexhayvne.com","truyensieuhay.com","www.pumpcrate.com","honghotduongpho.vn","motchilltvphim.com","phimsexsuong3x.net","player.phimapi.com","quangcaoyenbai.com","x.phimsexvn1.co.uk","audiotruyenfull.com","doctruyen3qhub.club","freeplayervideo.com","nettruyenviet10.com","xnxx-sex-videos.com","javgiga.wordpress.com","www.sieutamphim.cloud","www.toptruyenzone15.com"];
    const collectArglistRefIndices = (out, hn, r) => {
        let l = 0, i = 0, d = 0;
        let candidate = '';
        while ( l < r ) {
            i = l + r >>> 1;
            candidate = scriptletHostnames[i];
            d = hn.length - candidate.length;
            if ( d === 0 ) {
                if ( hn === candidate ) {
                    out.add(i); break;
                }
                d = hn < candidate ? -1 : 1;
            }
            if ( d < 0 ) {
                r = i;
            } else {
                l = i + 1;
            }
        }
        return i + 1;
    };
    const indicesFromHostname = (out, hnDetails, suffix = '') => {
        if ( hnDetails.hns.length === 0 ) { return; }
        let r = scriptletHostnames.length;
        for ( const hn of hnDetails.hns ) {
            r = collectArglistRefIndices(out, `${hn}${suffix}`, r);
        }
        if ( $hasEntities$ ) {
            let r = scriptletHostnames.length;
            for ( const en of hnDetails.ens ) {
                r = collectArglistRefIndices(out, `${en}${suffix}`, r);
            }
        }
    };
    const todoIndices = new Set();
    indicesFromHostname(todoIndices, scriptletGlobals.origins[0]);
    if ( $hasAncestors$ ) {
        for ( const entry of scriptletGlobals.origins ) {
            if ( entry.i === 0 ) { continue; }
            indicesFromHostname(todoIndices, entry, '>>');
        }
    }
    // Collect arglist references
    if ( todoIndices.size ) {
        const arglistRefs = /* 140 */ ["6","10,11","10,11","10,11","10,11","24","89","41","1","23","10,11","46,47,48,49,50","17,52,53,54,55","23","73","83","41","10,11","8","23","12,17","20","27","28","45","51","23","12,17","57","58","34","64","65","10,11","85,86","14","70","40","18","42","23,36","23,59","58","70","58","41,70","59","41","17","63","66","71","23","72","69","2","16","3,41,70","15","14","19","23","35","39,40","44","23","78","10,11","23","77","69","5,41,70","9","21","22,23","23","23","23","23,56","23","62","67","23","13,41","15","23","70","17","25,26","29","37","70","16,17","16","60","23,61","70","76","23","23","4","23","23","41","34","41","42","41,68","69","14","79","41","30,31,32,33","30,31,32,33","23","70","23,74,75,76","78","84","66","23","30,31,32,33","70","23","70","80","70","38","23","41","70","41","7,76","23","16,17","43","87,88","41,75","17,23,81","82"];
        for ( const i of todoIndices ) {
            for ( const ref of JSON.parse(`[${arglistRefs[i]}]`) ) {
                todo.add(ref);
            }
        }
    }
}

if ( $hasRegexes$ ) {
    const scriptletFromRegexes = /* 0 */ [];
    const { hns, path } = scriptletGlobals.origins[0];
    for ( let i = 0, n = scriptletFromRegexes.length; i < n; i += 2 ) {
        const { needle, hn, pn } = scriptletFromRegexes[i+0];
        let rehn, repn;
        for ( const target of hns ) {
            if ( target.includes(needle) === false ) { continue; }
            if ( rehn === undefined ) { rehn = new RegExp(hn); }
            if ( rehn.test(target) === false ) { continue; }
            if ( pn && path ) {
                if ( repn === undefined ) { repn = new RegExp(pn); }
                if ( repn.test(path) === false ) { continue; }
            }
            for ( const ref of JSON.parse(`[${scriptletFromRegexes[i+1]}]`) ) {
                todo.add(ref);
            }
        }
    }
}

// Execute scriptlets
if ( todo.size && todo.has(0) === false ) {
    const arglists = /* 90 */ ["","8,0,1","22,2,3,4","4,5","2,6","0,7,8","2,9","8,0,10","9,11","8,0,12","8,13,14","0,14,15","2,16","8,17,18","8,0,19","8,0,20","8,21,22","0,20,15","7,23","13,24","8,25,26","8,0,27","8,0,28","8,29,30","8,17,31","8,25,32","8,33,34","8,0,35","8,36,37","8,38,39","8,40,41","2,42","4,43,44","4,45,46","8,17,47","8,48,49","8,17,50","8,17,20","8,25,51","3,52,16","3,52,53","2,20","8,29,54","8,55,56","2,57","3,52,58","2,1","2,59","2,60","2,61","2,62","4,63","3,52,64,65,66","3,52,67","3,52,68","3,69,67","8,36,70","8,0,71","3,52,1","8,72,73","2,74","2,75","8,17,19","3,52,19","8,40,76","8,68,77","8,78,79","8,78","0,80,8","8,0,81","2,82","8,25,83","2,84","0,85,8","8,40,86","2,70","8,68,87","2,88","0,89,15","0,90,8","8,91,92","9,93","8,68,20","13,94","8,36,95","8,0,96","3,52,97","8,68,98","14,99,100","2,101"];
    const args = /* 102 */ ["document.addEventListener","ads","/#EXT-X-DISCONTINUITY(.|\\n){1","500}#EXT-X-DISCONTINUITY/gm","index.m3u8","Adblock","popUp","maxAds","0","parseInt","ai_run","AdtimaRender","Redirect","Object.defineProperty","ADMStorageFileCDN","noopFunc","sessionStorage","$","arrDirectLink","pop","open","document.getElementById","openPop","method:HEAD","0.default_ads_video","jQuery","popup","adx","popunder","WebAssembly","instantiate","adblock","Popup","setInterval","offsetHeight","Click","window.addEventListener","AdBlock","document.getElementsByClassName","reading-content","document.createElement","optad","pushOnPage","DisplayAHTML","5001","callback","6004","aff","JSON.parse","break;case $.","PopUnder","click_time","click","links","globalThis","JSON","fromCharCode","sp","fast_link","adsPlayer","adsPopupPlayer","adsTvc","keyPlayer","ads_num","d","elements",".art-control-fullscreen","e.target","setTimeout","fullscreenchange","localStorage","atob","document.querySelectorAll","popMagic","Math.round","Cookies",";break;case","appendChild","eval","$._Eu","ads_show","opup","document.cookie","window.open","oneClick","seconds","script","Aff","initialAdURLs","D4zz","timer","addEvent","popu","_$_d52e","props.children.[].props.tvc","Ads","lastPopunderTime","/acquirecardedsullen|POPUNDER_INTERVAL|lastPopunderTime/","window.location","target|onclick","a[href^=\"/video/\"]","adtimaConfig"];
    const { functionRefs } = scriptletGlobals;
    for ( const ref of todo ) {
        if ( ref < 0 ) { continue; }
        if ( todo.has(~ref) ) { continue; }
        const arglist = JSON.parse(`[${arglists[ref]}]`);
        const fn = functionRefs[arglist[0]];
        try { fn(...arglist.slice(1).map(a => args[a])); }
        catch { }
    }
}

/******************************************************************************/

// End of local scope
})("37087be1-ddf5-4f48-a484-f34457f6ae25");

void 0;
