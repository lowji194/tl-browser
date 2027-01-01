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

// adguard-tracking

// Important!
// Isolate from global scope
(function uBOL_cssGenericImport() {

const lowlyGeneric = new Map(/* 5 */[[18469,".ninja-recommend-block"],[15622,"#qoo-counter"],[2280,"#ramblerCounter"],[59658,"#top100counter"],[26885,".plugin-daily_count"]]);
const highlyGeneric = /* 13 */"div[data-testid=\"prism-taboola\"],\nimg[src^=\"//counter.ukr.net/\"],\namp-embed[type=\"taboola\"],\na[href^=\"http://click.hotlog.ru/\"],\na[href^=\"http://hitcounter.ru/top/stat.php\"],\na[href^=\"http://metrika.yandex.ru/stat/\"],\na[href^=\"http://top.mail.ru/jump\"],\na[href^=\"http://top100.rambler.ru/\"],\na[href^=\"http://www.liveinternet.ru/stat/\"],\na[href^=\"https://metrika.yandex.ru/stat/\"],\na[href^=\"https://top.mail.ru/jump\"],\nimg[src*=\"counter.yadro.ru\"],\nimg[src^=\"http://c.bigmir.net/\"]";
const exceptions = /* 5 */["a[href^=\"http://www.liveinternet.ru/stat/\"]","a[href^=\"http://metrika.yandex.ru/stat/\"]\na[href^=\"https://metrika.yandex.ru/stat/\"]","a[href^=\"http://metrika.yandex.ru/stat/\"]\na[href^=\"https://metrika.yandex.ru/stat/\"]","a[href^=\"http://metrika.yandex.ru/stat/\"]\na[href^=\"https://metrika.yandex.ru/stat/\"]","a[href^=\"http://metrika.yandex.ru/stat/\"]\na[href^=\"https://metrika.yandex.ru/stat/\"]"];
const hostnames = /* 5 */["diary.ru","yandex.by","yandex.kz","yandex.ru","yandex.com"];
const hasEntities = false;

self.genericSelectorMaps = self.genericSelectorMaps ?? [];
self.genericSelectorMaps.push(lowlyGeneric);
self.genericDetails = self.genericDetails ?? [];
self.genericDetails.push({ highlyGeneric, exceptions, hostnames, hasEntities });

})();

/******************************************************************************/
