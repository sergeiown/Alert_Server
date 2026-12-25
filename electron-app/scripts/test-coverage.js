// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alert-coverage-'));
fs.writeFileSync(
    path.join(tmpDir, 'discovered_locations.json'),
    JSON.stringify({ 5926: { type: 'city', title: 'м. Миколаїв', oblast: 'Миколаївська область', firstSeenAt: '2026-12-01T00:00:00.000Z' } })
);

let selected = [];
const mocks = {
    electron: { app: { getPath: () => tmpDir } },
    './appPaths': {
        getUserDataFile: (name) => path.join(tmpDir, name),
        getResourcePath: (...parts) => path.join(root, 'resources', ...parts),
    },
    './regionsStore': { getSelectedUids: () => selected },
};
const originalLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
    if (Object.prototype.hasOwnProperty.call(mocks, request)) return mocks[request];
    return originalLoad.call(this, request, parent, isMain);
};

const { filterAlerts, getLocationLookup } = require(path.join(root, 'src/main/services/locationFilter.js'));

const lookup = getLocationLookup();
const alertFor = (uid, extra = {}) => {
    const info = lookup.get(String(uid));
    return {
        id: `m-${uid}-air_raid`,
        location_uid: String(uid),
        location_title: info ? info.name : String(uid),
        location_oblast: lookup.get(String(info.stateUid)).name,
        alert_type: 'air_raid',
        started_at: '2026-12-25T00:00:00.000Z',
        ...extra,
    };
};
const notifiedOf = (uids, alerts) => {
    selected = uids;
    return filterAlerts({ alerts }).map((alert) => alert.location_uid);
};

function check(name, fn) {
    fn();
    console.log(`ok - ${name}`);
}

const MYKOLAIV_REGION = 17;
const MYKOLAIV_DISTRICT = 98;
const MYKOLAIV_CITY = 926;
const OCHAKIV = 931;
const OTHER_DISTRICT = 149;
const separateCity = { except_uids: ['926', '5926'] };

check('a community hears the alert of its district and sees the district as the place', () => {
    selected = [OCHAKIV];
    const [alert] = filterAlerts({ alerts: [alertFor(MYKOLAIV_DISTRICT)] });
    assert.strictEqual(alert.location_uid, String(MYKOLAIV_DISTRICT));
    assert.strictEqual(alert.location_title, lookup.get(String(MYKOLAIV_DISTRICT)).name);
});

check('a community and a district hear the alert of the whole region', () => {
    assert.deepStrictEqual(notifiedOf([OCHAKIV], [alertFor(MYKOLAIV_REGION)]), ['17']);
    assert.deepStrictEqual(notifiedOf([MYKOLAIV_DISTRICT], [alertFor(MYKOLAIV_REGION)]), ['17']);
});

check('an alert elsewhere stays silent', () => {
    assert.deepStrictEqual(notifiedOf([OCHAKIV], [alertFor(OTHER_DISTRICT), alertFor(MYKOLAIV_CITY)]), []);
    assert.deepStrictEqual(notifiedOf([31], [alertFor(14)]), []);
    assert.deepStrictEqual(notifiedOf([14], [alertFor(31)]), []);
});

check('a city alerted on its own ignores the alert of the district around it', () => {
    const alerts = [alertFor(MYKOLAIV_DISTRICT, separateCity)];
    assert.deepStrictEqual(notifiedOf([MYKOLAIV_CITY], alerts), []);
    assert.deepStrictEqual(notifiedOf([5926], alerts), []);
    assert.deepStrictEqual(notifiedOf([OCHAKIV], alerts), ['98']);
    assert.deepStrictEqual(notifiedOf([MYKOLAIV_CITY], [...alerts, alertFor(MYKOLAIV_CITY)]), ['926']);
});

check('without the hint from the server a city is covered by its district', () => {
    assert.deepStrictEqual(notifiedOf([MYKOLAIV_CITY], [alertFor(MYKOLAIV_DISTRICT)]), ['98']);
    assert.deepStrictEqual(notifiedOf([5926], [alertFor(MYKOLAIV_DISTRICT)]), ['98']);
    assert.deepStrictEqual(notifiedOf([5351], [alertFor(47)]), ['47']);
});

check('a district and a region still hear everything inside them', () => {
    const alerts = [alertFor(MYKOLAIV_DISTRICT, separateCity), alertFor(MYKOLAIV_CITY)];
    assert.deepStrictEqual(notifiedOf([MYKOLAIV_DISTRICT], alerts), ['98', '926']);
    assert.deepStrictEqual(notifiedOf([MYKOLAIV_REGION], alerts), ['98', '926']);
});

check('a city sent both as a city and as its community gives one alert', () => {
    const city = { ...alertFor(MYKOLAIV_CITY), id: 'm-5926-air_raid', location_uid: '5926', location_title: 'м. Миколаїв' };
    const community = alertFor(MYKOLAIV_CITY);
    [[MYKOLAIV_REGION], [MYKOLAIV_DISTRICT], [MYKOLAIV_CITY], [5926]].forEach((uids) => {
        [[community, city], [city, community], [city], [community]].forEach((alerts) => {
            assert.deepStrictEqual(notifiedOf(uids, alerts), ['926'], `${uids} ${alerts.map((alert) => alert.location_uid)}`);
        });
    });
    selected = [MYKOLAIV_REGION];
    assert.strictEqual(filterAlerts({ alerts: [city, community] })[0].location_title, lookup.get(String(MYKOLAIV_CITY)).name);
});

check('different kinds of alerts in one city stay apart', () => {
    const shelling = { ...alertFor(351), alert_type: 'artillery_shelling' };
    selected = [5351];
    assert.deepStrictEqual(filterAlerts({ alerts: [alertFor(351), shelling, { ...shelling, location_uid: '5351' }] }).map((alert) => alert.alert_type), ['air_raid', 'artillery_shelling']);
});

check('several communities of one district give one alert', () => {
    assert.deepStrictEqual(notifiedOf([OCHAKIV, 919, 920], [alertFor(MYKOLAIV_DISTRICT)]), ['98']);
});

check('every community in the directory hears its own district', () => {
    const communities = [...lookup.entries()].filter(([, info]) => info.type === 'community');
    assert.ok(communities.length > 1400);
    communities.forEach(([uid, info]) => {
        assert.deepStrictEqual(notifiedOf([uid], [alertFor(info.districtUid)]), [String(info.districtUid)], `${uid} ${info.name}`);
    });
});

Module._load = originalLoad;
fs.rmSync(tmpDir, { recursive: true, force: true });
process.exit(0);
