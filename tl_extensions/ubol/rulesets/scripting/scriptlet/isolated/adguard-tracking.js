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

// ruleset: adguard-tracking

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
    const scriptletHostnames = /* 404 */ ["dn.pt","2gis.*","al.com","gol.ru","gq.com","kio.ac","moz.de","nj.com","si.com","auto.ru","cbr.com","faz.net","inet.se","kbb.com","nfl.com","okko.tv","prm.com","pw.live","sky.pro","20min.ch","4game.ru","4lapy.ru","abema.tv","compo.de","coomer.*","eiga.com","ezviz.ru","gala.com","hgtv.com","hoyme.jp","idnes.cz","kari.com","kemono.*","mexc.com","nike.com","nosv.org","popin.cc","rtvi.com","self.com","temu.com","ufret.jp","usaa.com","wfmz.com","4game.com","afisha.ru","aikatu.jp","ap7am.com","coomer.st","fedex.com","giga.chat","gloria.hr","hpplus.jp","humbot.ai","kemono.cr","lamire.jp","loawa.com","minkou.jp","mlive.com","novakid.*","pcwelt.de","pelikan.*","picrew.me","pikabu.ru","pracuj.pl","predic.ro","sbs.co.kr","v-1.co.il","wired.com","ygosu.com","zdnet.com","abc.net.au","allure.com","bhol.co.il","decrypt.co","disqus.com","etnews.com","flo.com.tr","fxstreet.*","hopper.com","isplus.com","issuya.com","iusm.co.kr","j-cast.com","j-town.net","joinrs.com","moebelix.*","nordot.app","nypost.com","raenonx.cc","ralphs.com","realgm.com","taxguru.in","traicy.com","tvline.com","zoiper.com","373news.com","apkpure.com","artnews.com","aucfree.com","awkward.com","bg-mania.jp","blogher.com","cattime.com","cbsnews.com","complex.com","decider.com","dogdrip.net","dogtime.com","dropgame.jp","fntimes.com","foxnews.com","fxstreet.es","goodcar.com","ground.news","hotcars.com","incident.io","karofilm.ru","kinmaweb.jp","kion546.com","mego.travel","muragon.com","musinsa.com","myhixel.com","newsnow.com","nhnieuws.nl","nytimes.com","pagesix.com","pashplus.jp","pcworld.com","raycast.com","reuters.com","samchui.com","sherdog.com","spletnik.ru","the-sun.com","threads.net","variety.com","visible.com","wowhead.com","youskbe.com","2ndswing.com","artforum.com","azrhymes.com","baeldung.com","bamgosu.site","biedronka.pl","blogmura.com","boredpanda.*","carparts.com","collider.com","colliers.com","crafty.house","dailydot.com","donbalon.com","edaily.co.kr","etoday.co.kr","factually.co","faithhub.net","frysfood.com","gamerant.com","gamespot.com","gulflive.com","helloflo.com","huntress.com","jablickar.cz","kupibilet.ru","madewell.com","mashable.com","movieweb.com","niketalk.com","observer.com","opstream.fun","pcgamesn.com","pennlive.com","qtoptens.com","sheknows.com","sidereel.com","thegamer.com","thesun.co.uk","topspeed.com","tourister.ru","wallapop.com","wargamer.com","247sports.com","abc17news.com","autofrage.net","badmouth1.com","bethcakes.com","bloomberg.com","briefeguru.de","briefly.co.za","carscoops.com","cbssports.com","chanto.jp.net","cinemastar.ru","cinetrafic.fr","etoland.co.kr","express.co.uk","fintables.com","food4less.com","fredmeyer.com","fsm-media.com","giornalone.it","globalrph.com","goodnovel.com","honkailab.com","howtogeek.com","indiewire.com","itmedia.co.jp","kurashiru.com","lessentiel.lu","lifehacker.jp","makeuseof.com","malaymail.com","mariowiki.com","mcp.directory","melangery.com","modernmom.com","momtastic.com","motor-talk.de","mydaily.co.kr","nsjonline.com","peacocktv.com","pitchfork.com","play.xumo.com","ppomppu.co.kr","puckermom.com","pwinsider.com","spacenews.com","sportsrec.com","store.line.me","techradar.com","thesaurus.net","thestar.co.uk","thethings.com","timesnews.net","vnexpress.net","aihumanizer.ai","allrecipes.com","app.socios.com","awkwardmom.com","burger-king.by","cheatsheet.com","coloradoan.com","comingsoon.net","dailyvoice.com","donaukurier.de","epicurious.com","everyplate.com","femestella.com","gadgets360.com","genshinlab.com","iflscience.com","kompasiana.com","letterboxd.com","localnews8.com","m.dcinside.com","makemytrip.com","metacritic.com","moegirl.org.cn","motortrend.com","nana-press.com","ndtvprofit.com","robbreport.com","sandrarose.com","screenrant.com","slideshare.net","techcrunch.com","thatgossip.com","thenerdyme.com","thestar.com.my","usmagazine.com","arstechnica.com","bluegraygal.com","canadiantire.ca","convertcase.net","cyber.sports.ru","economist.co.kr","etnewskorea.com","foxbusiness.com","freeconvert.com","fxstreet-id.com","givemesport.com","jubilersezam.pl","m.bunjang.co.kr","mais.sbt.com.br","marketwatch.com","niice-woker.com","octobrowser.net","reportera.co.kr","ridgemerino.com","topstarnews.net","vodafone.com.au","woman.mynavi.jp","buzzfeednews.com","donanimhaber.com","dualshockers.com","flatpanelshd.com","footwearnews.com","freemcserver.net","jasminemaria.com","kyoteibiyori.com","lakeshowlife.com","lizzieinlace.com","lonestarlive.com","madeeveryday.com","mardomreport.net","mostlymorgan.com","oakvillenews.org","search.brave.com","simpleflying.com","sportalkorea.com","text-compare.com","worldhistory.org","carmagazine.co.uk","chaptercheats.com","cocokara-next.com","computerfrage.net","dustyoldthing.com","funtasticlife.com","fwmadebycarli.com","gardeningsoul.com","indianexpress.com","islamicfinder.org","lettyskitchen.com","motherwellmag.com","musicfeeds.com.au","novakidschool.com","pockettactics.com","secure-signup.net","superherohype.com","tablelifeblog.com","thecelticblog.com","thefreebieguy.com","toyotaklub.org.pl","utanmazkizlar.com","videogamemods.com","addons.mozilla.org","computerweekly.com","gfinityesports.com","hindustantimes.com","homeglowdesign.com","insider-gaming.com","lifeinleggings.com","liveandletsfly.com","maketecheasier.com","nationalreview.com","pinkonthecheek.com","ricardocuisine.com","samsungmagazine.eu","ssnewstelegram.com","the-japan-news.com","thefashionspot.com","turkifsalar7.space","windowscentral.com","businessinsider.com","channelnewsasia.com","didyouknowfacts.com","easyhindityping.com","footballtransfer.ru","hometownstation.com","honeygirlsworld.com","ici.radio-canada.ca","logicieleducatif.fr","milestomemories.com","royalmailchat.co.uk","sloughexpress.co.uk","upload.dcinside.com","yorkshirepost.co.uk","bailiwickexpress.com","becomingpeculiar.com","insurancejournal.com","lehighvalleylive.com","relevantmagazine.com","reptilesmagazine.com","slobodnadalmacija.hr","spotofteadesigns.com","thebeautysection.com","thephoblographer.com","barnsleychronicle.com","collinsdictionary.com","competentedigitale.ro","news.golfdigest.co.jp","smithsfoodanddrug.com","theplayerstribune.com","travelingformiles.com","automobile-catalog.com","commercialobserver.com","official.coomer.com.co","thekrazycouponlady.com","watchdocumentaries.com","nothingbutnewcastle.com","thecurvyfashionista.com","thestockmarketwatch.com","stacysrandomthoughts.com","thegentlemansjournal.com","dictionnaire.lerobert.com","muddybootsanddiamonds.com","sportsgamblingpodcast.com","thenonconsumeradvocate.com","maidenhead-advertiser.co.uk","cleverfit.fitness-konzepte.de","oxfordlearnersdictionaries.com","frogsandsnailsandpuppydogtail.com"];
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
        const arglistRefs = /* 404 */ ["61,62","29","204","83","149","59,60","95,96","204","2,3,4,5,6","21,22","204","11,12,13,14,15,16","38,115","66","40","155","109","182,183","159","37","134,135","93,94","199","52","188","30","126","122","10","2,3,4,5,6","143,144,145,146,147","136,137","188","29,30,69,70,71,72,73","189,190,191,192","2,3,4,5,6","27","33","149","187","2,3,4,5,6","202","2,3,4,5,6","134,135","82","2,3,4,5,6","2,3,4,5,6","188","207","81","2,3,4,5,6","140,141","158","188","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","204","114","205","117","2,3,4,5,6","177","24","204","8","35","149","2,3,4,5,6","121","74","149","153,154","86","53,138","2,3,4,5,6","125","2,3,4,5,6","132","2,3,4,5,6","1,2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","195","102","204","123,124,203","2,3,4,5,6","107","204","2,3,4,5,6","2,3,4,5,6","204","194","2,3,4,5,6","84,85","204","2,3,4,5,6","204","2,3,4,5,6","204","204","203","50","204","2,3,4,5,6,142","204","2,3,4,5,6","2,3,4,5,6","19,206","2,3,4,5,6","130","34","204","125","41","2,3,4,5,6","204","57","2,3,4,5,6","198","91,92","43,44","67,68","116","203,204","2,3,4,5,6","150","166,167","25","204","204","29,196","123","171","18","201","185,186","119","130","204","120","205","2,3,4,5,6","20","2,3,4,5,6","165","39","204","38","204","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","99","204","107","204","36","204","204","127,128","2,3,4,5,6","39","200","54,55","204","2,3,4,5,6","204","46","65","203,204","204","204","204","204","56","204","87","157","65","203","204","2,3,4,5,6","2,3,4,5,6","204","118","204","162","2,3,4,5,6","203","2,3,4,5,6","41","2,3,4,5,6","2,3,4,5,6","124","151","107","107","204","2,3,4,5,6","2,3,4,5,6","106","2,3,4,5,6","204","203","23,49","2,3,4,5,6","37","2,3,4,5,6","204","2,3,4,5,6","2,3,4,5,6","197","204","204","204","2,3,4,5,6","2,3,4,5,6","204","51","149","75,76,77,78,79","148","204","205","204","2,3,4,5,6","20","139","2,3,4,5,6","2,3,4,5,6","204","204","163,164","158","152","40","204","80","205","110","204","204","42","131","116","204","2,3,4,5,6","2,3,4,5,6","124","2,3,4,5,6","113","204","26","160,161","36,48","9","63","2,3,4,5,6","2,3,4,5,6","204","204","204","116","193","2,3,4,5,6","204","58","90","172,173,174","204","169","1,2,3,4,5,6","156","2,3,4,5,6","2,3,4,5,6","206","204","2,3,4,5,6","204","125","7","170","97","2,3,4,5,6","100","2,3,4,5,6","101","1","56","31,32","2,3,4,5,6","133","204","2,3,4,5,6","204","2,3,4,5,6","204","2,3,4,5,6","2,3,4,5,6","204","204","204","204","204","204","64","204","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","204","204","2,3,4,5,6","2,3,4,5,6","204","204","204","2,3,4,5,6","111,112","1,2,3,4,5,6","204","204","204","114","65","1,2,3,4,5,6","204","204","204","2,3,4,5,6","204","29","2,3,4,5,6","175,176","89","204","168,184","204","204","204","204","2,3,4,5,6","204","204","125","2,3,4,5,6","204","28","204","98","178,179,180,181","103,104,105","17","204","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","204","129","2,3,4,5,6","204","204","204","26","2,3,4,5,6","204","204","204","204","2,3,4,5,6","2,3,4,5,6","2,3,4,5,6","204","204","2,3,4,5,6","204","2,3,4,5,6","204","45","107","47","204","2,3,4,5,6","204","188","108,125","2,3,4,5,6","204","204","2,3,4,5,6","204","125","2,3,4,5,6","204","204","204","204","88","2,3,4,5,6","204"];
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
    const arglists = /* 208 */ ["","0,0,1","4,2,3","4,4,3","4,5,3","4,6,3","4,7,3","10,8,9,10","1,11,12,13,14","1,15,12,13,16","5,17,18","4,19,3","4,20,3","3,19,3","3,21,3","3,22,3","3,23,3","2,24,25,26","2,27,25,28","4,29,3","5,30,31","4,32,33","4,34,33","1,35,12","7,36,12","4,37,38","7,39,40","4,41,42","7,43,12","4,44,3","4,45,3","0,0,46","6,46","4,47,3","4,48,3","4,49,3","4,50,3","4,51,3","4,52,3","4,53,3","4,54,3","4,55,3","4,56,3","3,57,3","3,58,3","0,0,59","4,60,3","4,61,3","4,62,3","4,63,3","4,64,3","4,65,3","4,66,3","1,67,12","10,68,69","10,70,71","4,72,3","4,73,3","4,74,3","4,75,3","4,76,3","4,77,3","4,78,3","4,79,3","4,80,81","0,0,82","4,83,3","4,84,3","4,85,3","4,86,3","4,87,3","4,88,3","4,89,3","4,90,3","4,91,3","4,92,3","4,93,3","4,94,3","4,95,3","4,96,3","4,97,3","4,98,3","4,99,3","4,100,3","4,101,3","0,0,102","4,103,3","10,104,71","4,105,3","4,106,3","4,107,3","4,108,3","4,109,3","4,110,3","4,111,3","4,112,3","4,113,3","4,114,3","0,0,115","4,116,3","4,117,3","4,118,3","4,119,3","4,120,3","4,121,3","4,122,3","4,123,3","4,124,3","4,125,3","4,126,3","4,127,3","4,128,3","4,129,3","10,130,131","4,132,3","4,133,3","4,134,3","4,135,3","4,136,3","4,137,3","4,138,3","10,139,71","4,140,3","4,141,3","4,142,3","4,143,3","4,144,3","4,145,3","4,146,3","4,147,3","4,148,3","1,149,12,13,150","4,151,3","10,152,71","4,153,3","4,154,3","4,155,3","4,156,3","10,157,71","10,158,71","4,159,3","4,160,3","10,161,71","4,162,3","4,163,3","4,164,3","4,165,3","4,166,3","10,167,168,169","4,170,3","10,171,71","4,172,3","4,173,3","4,174,3","3,175,3","4,176,3","4,177,3","4,178,3","4,179,3","4,180,3","4,181,3","4,182,3","4,183,3","4,184,3","4,185,3","4,186,3","4,187,3","3,187,3","4,188,3","4,189,3","4,190,3","10,191,192,193","4,194,3","4,195,3","4,196,3","10,197","10,198,199","10,200,69","4,201,3","4,202,3","4,203,3","4,204,3","4,205,3","4,206,3","4,207,3","4,208,3","3,208,3","4,209,3","4,210,81","4,211,3","4,212,3","4,213,3","4,214,3","4,215,3","5,216,217","4,218,3","4,219,3","6,220","1,221,33,13,222","0,0,223","6,224","4,225,3","1,226,12,42,227,12","0,0,228","0,0,229","0,0,230","7,231,12","4,232,81"];
    const args = /* 233 */ ["script","error-report.com","adshield-analytics-uuid","$remove$","/_fa_dXVpZA==$/","/_fa_Y2FjaGVfaXNfYmxvY2tpbmdfYWNjZXB0YWJsZV9hZHM=$/","/_fa_Y2FjaGVfaXNfYmxvY2tpbmdfYWRz$/","/_fa_Y2FjaGVfYWRibG9ja19jaXJjdW12ZW50X3Njb3Jl$/","a[href^=\"/products/\"]","?imp_id","removeParam","__suuid","1","/",".sbs.co.kr","_gid",".moegirl.org.cn","block-user","#root.block-user","com.adobe.reactor.core.visitorTracking.pagesViewed","com.adobe.reactor.core.visitorTracking.sessionCount","com.adobe.reactor.core.visitorTracking.landingTime","com.adobe.reactor.core.visitorTracking.trafficSource","com.adobe.reactor.core.visitorTracking.landingPage","img.lazy-load[data-src]:not([src^=\"http\"])","src","[data-src]","iframe[data-lazy-src]:not([src^=\"http\"])","[data-lazy-src]","anon_fpid","async-hide","html","__rtbhouse.lid","0","ludca","cX_G","gptrackCookie","ajs_anonymous_id","null","_ga","OK","_ss_pp_id","","fp","/^_ym/","_yjsu_yjad","am_FPID","viewer-id","anon-user-info","v1_device_id","ppid","clientId","visitorId","optimizely-vuid","deviceId","device_uuid","glomexUser","nfPageCount","pageCount","MkiTracUUID","opstream:device-id","userIdentifier","uds_anon_id","s_ubid","poll_anonymous_id","impressionTrackingSessionId","rid","disqus_tracking_optout","a[href^=\"https://zdcs.link/\"]","?u","a[href^=\"https://cc.mashable.com/v1/otc/\"]","?url","/^optimizely_data/","/^snowplowOutQueue_/","nx_anon_id_v1","/^kio.ac_fa_/","affiliate_advertiser_stats","aries__uuid","altair","mtid","app.usageMetricsOptOut","true","nnAnalytics","/^optimizely/","udid","cs_fpid","mexc_local_fingerprint_visitorId","mexc_local_fingerprint","mexc_local_fingerprint_sys_info","mexc_fingerprint_all_config_init_time","__watchman_anonymous_id$$_","snowplowOutQueue_Presentation Layer","com.kochava.tracker.EventQueue","com.kochava.tracker.DeviceId","_xumo_omnitureDeviceId","_xumo_xumoDeviceId","_xumo_ifaId","mindboxDeviceUUID","/DEVICE_ID/","/adtech_uid/","uniqueClientId","__BEACON_deviceId","/__apkpureFirstInteractionType|fingerprintjs|pvid/i","spindl_persistent_id","a[href*=\"/go?\"]","one_stats_metadata","anonUserTrackingID","rl_anonymous_id","ANONYMOUS_CUSTOMER_ID","user_id","marketing","client_id","AvoInstallationId","/^snowplow/","pvid","MonsterInsightsDualTracker","userBrowserId","oc_uuid","kl-uid","coveo_cid","fenrir_anonymous_id","anonymous_id","universal_id","UUID","analytics-device","/^ab\\.storage\\./","/deviceId/","user_insights","ev_did","ev_sid","a[href^=\"https://click.justwatch.com/\"]","?r","ftr","visitorInfo","/^statsig/","PAPVisitorId","/statsig|youboraDeviceUUID/","__adm_uid","visitor_hash",".c-articleContent p a[href^=\"https://cc.zdnet.com/\"]","_gal1","ow/social-browser-storage","SPOTIM_DEVICE_UUID_V2","__anon_id","userUuid","builderVisitorId","snowplowOutQueue_cf","RC_PLAYER_USER_ID","uw-uid","FP_visitorID","epicurious.com","ld:$anonUserId","a[href^=\"/ExternalLinkRedirect?\"]","fingerprint","trackingEvents","device_id","rees46_device_id","a[href*=\"://disq.us/url?url=\"]","a[href^=\"https://go.redirectingat.com/?id=\"]","fw_se","fw_uid","a[href^=\"/link.php?url=\"]","_cX_segmentInfo","_cX_atfr","_cX_cons","_cc_id","_ls_ttl","a[href^=\"https://s.ppomppu.co.kr?\"][href*=\"&target=\"]","?target","base64decode","/^avoinspector/","a[href*=\"skimresources.com\"]","/_mpq|_mixpanel/","/_fpi|_duid/","analyticsUserId","analyticsSessionId","sbid_logUid","/^sports:/","/^mprtcl-/","/__anon_id|browserId/","/^(sales-ninja|snj)/","marketingCloudVisitorID","PERSONAL_FLIGHT_emperiaResponse","/^recommendation_uuid/","/^fosp_/","orig_aid","bp-analytics","/ph_phc_/","/^_c(b|hartbeat)/","signifydSessionIdInfo","youbora.youboraDeviceUUID","a[href*=\"?xmt=\"]","[href]","removeParam:xmt","au/last_seen_pixels","permutive-data-misc","permutive-app","a[href^=\"https://prod.outgoing.prod.webservices.mozgcp.net/\"]:not([title]","a[href^=\"https://prod.outgoing.prod.webservices.mozgcp.net/\"][title]","[title]","a[href^=\"https://pikabu.ru/\"][href*=\"?u=\"]","vf.analytics.ppid","vf.analytics.section","vf.analytics.us","vf.analytics.up","uuid","randomId","ht_cdp","zafusr","_nano_fp","plausible_ignore","pi_pageview_count","pi_visit_count","pi_visit_track","pulse_insights_udid","criteo_fast_bid","track-click","a","TRACKING_EVENTS","adrcid","dotcom_user","_dd_s","musinsa.com","NREUM","dns_cookie","browser-ids","GPC","reload","data-adm-url","v4ac1eiZr0","admiral","admbenefits","fdx_enable_new_detail_page"];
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
