// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WAVE_MS = 3 * MINUTE_MS;
const HORIZONS_HOURS = [1, 2, 3, 6, 12, 24];
const LONG_ALERT_MS = 2 * DAY_MS;

function countUpTo(sorted, value) {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
        const middle = (low + high) >> 1;
        if (sorted[middle] <= value) low = middle + 1;
        else high = middle;
    }
    return low;
}

class Timeline {
    constructor(alerts, fromMs, toMs) {
        this.waves = [];
        this.from = [];
        this.to = [];
        alerts.forEach(({ startMs, endMs }) => {
            if (!this.waves.length || startMs - this.waves[this.waves.length - 1] > WAVE_MS) this.waves.push(startMs);
            const until = Math.min(endMs, startMs + LONG_ALERT_MS);
            const last = this.to.length - 1;
            if (last >= 0 && startMs <= this.to[last]) {
                this.to[last] = Math.max(this.to[last], until);
            } else {
                this.from.push(startMs);
                this.to.push(until);
            }
        });
        this.fillHours(Math.floor(fromMs / HOUR_MS), Math.floor(toMs / HOUR_MS));
    }

    fillHours(firstHour, lastHour) {
        const size = Math.max(0, lastHour - firstHour + 1);
        this.firstHour = firstHour;
        this.quiet = new Uint8Array(size);
        this.untilNext = new Float64Array(size);
        this.quietSum = new Uint32Array(size + 1);
        this.freshSum = new Uint32Array(size + 1);
        this.hitSums = HORIZONS_HOURS.map(() => new Uint32Array(size + 1));
        for (let i = 0; i < size; i++) {
            const at = (firstHour + i) * HOUR_MS;
            this.quiet[i] = this.stateAt(at).active ? 0 : 1;
            this.untilNext[i] = this.untilNextAfter(at);
            this.quietSum[i + 1] = this.quietSum[i] + this.quiet[i];
            this.freshSum[i + 1] = this.freshSum[i] + (this.wavesBetween(at - HOUR_MS, at) ? 1 : 0);
            HORIZONS_HOURS.forEach((hours, h) => {
                this.hitSums[h][i + 1] = this.hitSums[h][i] + (this.quiet[i] && this.untilNext[i] <= hours * HOUR_MS ? 1 : 0);
            });
        }
    }

    stateAt(ms) {
        const index = countUpTo(this.from, ms) - 1;
        if (index < 0) return { active: false, sinceMs: Infinity };
        if (this.to[index] > ms) return { active: true, sinceMs: 0 };
        return { active: false, sinceMs: ms - this.to[index] };
    }

    untilNextAfter(ms) {
        const index = countUpTo(this.from, ms);
        return index < this.from.length ? this.from[index] - ms : Infinity;
    }

    wavesBetween(afterMs, upToMs) {
        return countUpTo(this.waves, upToMs) - countUpTo(this.waves, afterMs);
    }

    hourRange(nowMs, days, lagHours = 0) {
        const end = Math.floor(nowMs / HOUR_MS) - lagHours - this.firstHour + 1;
        const start = Math.max(0, Math.ceil((nowMs - days * DAY_MS) / HOUR_MS) - this.firstHour);
        return [start, Math.max(start, Math.min(end, this.quiet.length))];
    }

    hits(nowMs, days, h) {
        const [start, end] = this.hourRange(nowMs, days, HORIZONS_HOURS[h]);
        return { hits: this.hitSums[h][end] - this.hitSums[h][start], hours: this.quietSum[end] - this.quietSum[start] };
    }

    hitsAroundHour(nowMs, days, h) {
        const now = Math.floor(nowMs / HOUR_MS) - this.firstHour;
        const horizonMs = HORIZONS_HOURS[h] * HOUR_MS;
        let hits = 0;
        let hours = 0;
        for (let day = 1; day <= days; day++) {
            for (let shift = -1; shift <= 1; shift++) {
                const i = now - day * 24 + shift;
                if (i < 0 || i >= this.quiet.length || !this.quiet[i]) continue;
                if ((this.firstHour + i) * HOUR_MS + horizonMs > nowMs) continue;
                hours++;
                if (this.untilNext[i] <= horizonMs) hits++;
            }
        }
        return { hits, hours };
    }

    activeShare(nowMs, days) {
        const [start, end] = this.hourRange(nowMs, days);
        return end > start ? 1 - (this.quietSum[end] - this.quietSum[start]) / (end - start) : 0;
    }

    freshShare(nowMs, days) {
        const [start, end] = this.hourRange(nowMs, days);
        return end > start ? (this.freshSum[end] - this.freshSum[start]) / (end - start) : 0;
    }
}

module.exports = { Timeline, HORIZONS_HOURS, HOUR_MS, DAY_MS, WAVE_MS, LONG_ALERT_MS };
