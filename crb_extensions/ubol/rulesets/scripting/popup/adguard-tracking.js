/*******************************************************************************

    uBlock Origin Lite - a comprehensive, MV3-compliant content blocker
    Copyright (C) 2026-present Raymond Hill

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

// Important!
// Isolate from global scope
(function uBOL_preventPopup() {

    const details = {"id":"adguard-tracking","block":{"hostnames":["shhh.lol","foot.wiki","mymap.icu","stopify.co","xtube.chat","joinmy.site","mymap.quest","gamingfun.me","imagehub.fun","imghost.pics","map-s.online","pichost.pics","shrekis.life","cryp-o.online","gamergirl.pro","location.cyou","picshost.pics","toldyouso.lol","account.beauty","catsnthing.com","crypto-o.click","imagehost.pics","myprivate.pics","noodshare.pics","catsnthings.fun","photospace.life","photovault.pics","screenshot.best","screensnaps.top","cheapcinema.club","headshot.monster","photovault.store","screenshare.pics","sharevault.cloud","fortnitechat.site"],"regexes":["canaryt","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?canarytokens\\\\.com\\\\/.*?\\\\/.*?\\\\/.*?\\\\.\",\"f\":\"i\"}]","media.r","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?media\\\\.r18\\\\.com\\\\/track\\\\/\",\"f\":\"i\"}]"]},"allow":{"hostnames":[],"regexes":[]}};

    self.preventPopupDetails = self.preventPopupDetails || [];
    self.preventPopupDetails.push(details);

})();
