
export const COOLDOWN = 4;
export const RELIEF_WINDOW = 8;

export function createMonitor(trigger) {
  let clock = 0;
  let last = {};
  let laneTimes = [];
  let hornTimes = [];
  let slowT = 0;
  let fastT = 0;
  let brakeT = 0;
  let seriousDone = false;
  let clean = 0;
  let rageAt = -Infinity;

  function fire(key, interrupt) {
    if (last[key] !== undefined && clock - last[key] < COOLDOWN) return false;
    const ok = trigger(key, { interrupt: !!interrupt });
    if (ok) last[key] = clock;
    return !!ok;
  }

  function reset() {
    clock = 0;
    last = {};
    laneTimes = [];
    hornTimes = [];
    slowT = 0;
    fastT = 0;
    brakeT = 0;
    seriousDone = false;
    clean = 0;
    rageAt = -Infinity;
  }

  function event(name) {
    switch (name) {
      case "crash":
        clean = 0;
        fire("crash_hard", true);
        break;
      case "wall":
        clean = 0;
        fire("scrape_wall", false);
        break;
      case "pothole":
        clean = 0;
        fire("pothole_hit", false);
        break;
      case "lane":
        laneTimes.push(clock);
        laneTimes = laneTimes.filter((t) => clock - t <= 1.2);
        if (laneTimes.length >= 3 && fire("swerve_panic", false)) laneTimes = [];
        if (clock - rageAt <= RELIEF_WINDOW) {
          rageAt = -Infinity;
          fire("tailgater_relief", false);
        }
        break;
      case "tailgater":
        if (fire("tailgater_rage", false)) rageAt = clock;
        break;
      case "nearmiss":
        fire("near_miss", false);
        break;
      case "horn":
        hornTimes.push(clock);
        hornTimes = hornTimes.filter((t) => clock - t <= 3);
        if (hornTimes.length >= 5 && fire("horn_spam", false)) hornTimes = [];
        break;
      case "radio_on":
        fire("radio_intro", false);
        break;
      case "gameover":
        fire("gameover", true);
        break;
      default:
        break;
    }
  }

  function update(dt, s) {
    clock += dt;
    clean += dt;

    if (clean >= 25) {
      clean = fire("clean_streak", false) ? 0 : 24;
    }

    if (s.braking) {
      brakeT += dt;
      if (brakeT >= 0.5 && !seriousDone) {
        seriousDone = true;
        fire("serious", false);
      }
    } else {
      brakeT = 0;
      seriousDone = false;
    }

    if (s.speedMult < 0.6) {
      slowT += dt;
      if (slowT >= 3.5) slowT = fire("crawl_slow", false) ? 0 : 2.5;
    } else {
      slowT = 0;
    }

    if (s.speedMult > 1.3) {
      fastT += dt;
      if (fastT >= 2.5) fastT = fire("overspeed", false) ? 0 : 1.5;
    } else {
      fastT = 0;
    }
  }

  return { event, update, reset };
}
