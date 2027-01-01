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

// ruleset: vie-vn-desktop

// Important!
// Isolate from global scope

// Start of local scope
(function uBOL_scriptlets($SECRET_ID$) {

/******************************************************************************/

const scriptletGlobals = self[$SECRET_ID$];

if ( scriptletGlobals.origins.length === 0 ) { return; }

/******************************************************************************/

const $hasHostnames$ = true;
const $hasEntities$ = true;
const $hasAncestors$ = false;
const $hasRegexes$ = false;

/******************************************************************************/

const todo = new Set();

if ( $hasHostnames$ ) {
    const scriptletHostnames = /* 118 */ ["aii.sh","oii.la","tpi.li","tv3.lv","wco.tv","lnbz.la","veev.to","babia.to","doods.to","emoji.gg","sms24.me","strmup.*","eodev.com","fc-lc.xyz","lulu0.ovh","sextb.net","uwupad.me","brainly.in","brainly.ph","brainly.pl","brainly.ro","gleaks.pro","idhubs.app","knshow.com","leeapk.com","ranker.com","seoliv.com","sms24.info","ukussa.net","vidnest.io","xszav1.com","brainly.com","brainly.lat","edumail.icu","payskip.org","rsgames.xyz","streamup.ws","vidnest.fun","xfreehd.com","youporn.com","zeperfs.com","znanija.com","arkadium.com","cardiagn.com","coinfalo.com","noctua.paris","sportnews.to","sportshub.to","vidnest.live","wispbyte.com","worldmak.com","apkmirror.com","brainly.co.id","fireliker.com","interfans.org","laptrinhx.com","pc-builds.com","techypopat.in","wcoforever.tv","wcostream.com","wcostream.net","wcostream.org","apkmoddone.com","brainly.com.br","coinadster.com","goodstream.one","jpopsingles.eu","pornhoarder.io","shemaleraw.com","shorterall.com","soranews24.com","tojimangas.com","123multihub.one","crypto-radio.eu","techedubyte.com","twitchnosub.com","ukradiolive.com","wujek-gadzet.pl","xkeezmovies.com","godstoryinfo.com","ielts-isa.edu.vn","myonlineradio.at","myonlineradio.de","myonlineradio.hu","myonlineradio.nl","myonlineradio.sk","myradioenvivo.ar","myradioenvivo.mx","myradioonline.cl","myradioonline.es","myradioonline.it","myradioonline.pl","myradioonline.ro","temp-mail.africa","vichitrainfo.com","whentostream.com","cryptednews.space","elamigosgamez.net","fetcheveryone.com","freex2line.online","lihatgambar.my.id","tiktokcounter.net","watchanimesub.net","flacdownloader.com","ftuapps.farlad.com","healthy4pepole.com","irishradiolive.com","leagueofgraphs.com","myradioendirect.fr","unityassetpack.com","allindiabullion.com","pokemon-project.com","blackwoodacademy.org","laweducationinfo.com","sarkarijobcorner.com","starkroboticsfrc.com","panel.freemcserver.net","deblocker.merkulov.design"];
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
        const arglistRefs = /* 118 */ ["57","57","57","2","59","57","45","46","45","42","60,61,62","26","53","22","35","5","24","53","53","53","53","40","15","4","10","14","47","60,61,62","9","10","52","53","53","41","31,32","30","26","10","56","3","27","53","66","28,29,30","7","17","44","43","10","12","36","67","53","49","37","65","33","16","59","59","59","59","48","53","8","35","25","10","1","58","63,64","1","25","47","54","23","55","25","50","30","1","55","55","55","55","55","55","55","55","55","55","55","55","9","30","25","47","19","38","68","13","47","59","11","20","18","55","2","55","39","21","34","47","30","6","47","51","1"];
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
    const arglists = /* 69 */ ["","0,0,1","1,2,3","0,0,4","0,0,5","2,6,7,8","0,0,9","0,0,10","0,0,11","0,0,12","0,0,13","0,0,14","19,15","0,0,16","3,17,8","0,0,18","0,0,19","4,20,8","0,0,21","0,0,22","0,0,23","0,0,24","0,0,25","0,0,26","0,0,27","0,0,28","0,0,29","0,0,30","1,31,32","1,33,32","1,34,32","0,0,35","0,0,36","0,0,37","0,0,38","0,0,39","0,0,40","0,0,41","0,0,42","0,0,43","0,0,44","0,0,45","0,0,46","0,0,47","0,0,48","0,0,49","0,0,50","5,51,52","2,53,54,55","0,0,56","0,0,57","2,58,59,3","0,0,60","4,61,62","0,0,63","1,64,32","0,0,65","0,0,66","1,67,32","0,0,68","5,69,70","5,71,72","5,73,74,75","5,76,77","2,78,79,80","5,81,82","1,83,8","5,84,85","0,0,86"];
    const args = /* 87 */ ["script","\"adsSrc\"","__adblocker","false","/window\\.[\\s\\S]*?_zone_[\\s\\S]*?{\"zone_id\":/","abwall","html","data-adfree","true","detect","/reverse\\(\\)\\.join\\(/","blocked","bait","baitCheck","baits","disable-adblocker","adsbygoogle.push","adblocker_pop_shown","__AB_DET","googletag","is_vip","div-gpt-ad-","checkAdblockUser","showAntiAdblockOverlay","/adScripts|bait/","AdscoreInit","accessGate","checkAdBlock","eval(function(p,a,c,k,e,d)","AdBlock","$(\".adsbygoogle\").length","__eoi","1","__gpi","__gads","/globalThis\\.[\\s\\S]*?\\.disabled/","adguard_detected","freestar","closePlayer","showADBOverlay","detectAdBlock","adBlockAction","ab.php","noteAlert","fuckAdBlock","enable_ad_block_detector","smelly","Databffbdb","Dev tools checker","veevad-interstitial","!document.getElementById(btoa(","is-hidden","#checkclick",".adsbygoogle","data-ad-status","0","Ad Blocker","eazy_ad","body","data-adb","ad blocker","simple-funnel-name","$remove$","adblock-message","stpdsck",".abk_msg","/checkAdblockUser|AdBlockCheck|\\.offsetHeight/","_popfired","window.location.replace(\"/inc/embed/embed.html\")","preloader",".preloader","placeholder-content",".placeholder-content","placeholder",".placeholder:not(span[class=\"placeholder\"]:empty)","complete","hidden_share","div[id^=\"post-\"]","img[data-sco-src]","src","[data-sco-src]","post-ads",".post-content.post-ads","ark_adfree","disabled","a.downloadButton.disabled","/throw new Error\\(\\);/"];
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
