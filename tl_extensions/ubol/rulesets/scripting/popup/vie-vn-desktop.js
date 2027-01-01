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

    const details = {"id":"vie-vn-desktop","block":{"hostnames":["faecbook.vn","fullcrack.vn","faceb00k.com.vn","m-facebookk.com.vn","taikhoanvps.com.vn","vienthongviettel.vn","vww-facebook.com.vn","www-facebooks.com.vn","formspark.rongviet.com.vn"],"regexes":[]},"allow":{"hostnames":["adv.gg","ads.vk.ru","ads.x.com","ads.vk.com","ads.finance","ads.temu.com","adv.asahi.com","ads.google.com","ads.openai.com","ads.tiktok.com","ads.spotify.com","ads.taboola.com","ads.twitter.com","ads.doordash.com","ads.listonic.com","ads.snapchat.com","ads.midwayusa.com","ads.pinterest.com","adv.lack-girl.com","dashboard.mgid.com","accounts.google.com","ads.cs.washington.edu","ads.elevateplatform.co.uk","ads.atmosphere.copernicus.eu"],"regexes":["ojrq.ne","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?ojrq\\\\.net\\\\/p\\\\/\\\\?return=\",\"f\":\"i\"}]","hqq.tv/","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?hqq\\\\.tv\\\\/.*?player\\\\/.*?\\\\.php\",\"f\":\"i\"}]","mp4uplo","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?mp4upload\\\\.com\\\\/embed-.*?\\\\.html\",\"f\":\"i\"}]","ad.doub","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?ad\\\\.doubleclick\\\\.net\\\\/clk.*?&destinationurl=\",\"f\":\"i\"},{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?ad\\\\.doubleclick\\\\.net\\\\/ddm\\\\/clk\\\\/.*?http\",\"f\":\"i\"},{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?ad\\\\.doubleclick\\\\.net\\\\/ddm\\\\/trackclk\\\\/.*?http\",\"f\":\"i\"}]","ads.sho","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?ads\\\\.shopee\\\\..*?\\\\/\",\"f\":\"i\"}]","biz.yel","[{\"re\":\"^[^:]+:\\\\/\\\\/([^:/]+\\\\.)?biz\\\\.yelp\\\\.com\\\\/ads\\\\?\",\"f\":\"i\"}]"]}};

    self.preventPopupDetails = self.preventPopupDetails || [];
    self.preventPopupDetails.push(details);

})();
