/**
 * Time Formatting Utilities
 */

const formatToHHMM = (date) => {
  const d = new Date(date);
  return d.toTimeString().slice(0, 5);
};

const getMinutesFromMidnight = (timeStr) => {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
};

const isWithinRange = (target, start, end) => {
  const t = getMinutesFromMidnight(target);
  const s = getMinutesFromMidnight(start);
  const e = getMinutesFromMidnight(end);
  
  if (e < s) { // Overnight range
    return t >= s || t < e;
  }
  return t >= s && t < e;
};

module.exports = {
  formatToHHMM,
  getMinutesFromMidnight,
  isWithinRange
};
