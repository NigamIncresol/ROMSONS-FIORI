sap.ui.define([], function () {
  "use strict";

  var oFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

  function qty(vValue) {
    if (vValue === null || vValue === undefined || vValue === "") {
      return vValue;
    }
    var fValue = parseFloat(vValue);
    return isNaN(fValue) ? vValue : oFormat.format(fValue);
  }

  // Decimal hours -> "6H 30M 15S"
  function hoursHMS(vValue) {
    if (vValue === null || vValue === undefined || vValue === "") {
      return "";
    }
    var fValue = parseFloat(vValue);
    if (isNaN(fValue)) {
      return vValue;
    }
    var iTotalSec = Math.round(fValue * 3600);
    return durationHMS(
      Math.floor(iTotalSec / 3600),
      Math.floor((iTotalSec % 3600) / 60),
      iTotalSec % 60,
    );
  }

  function durationHMS(iH, iM, iS) {
    return (
      iH +
      "H " +
      String(iM).padStart(2, "0") +
      "M " +
      String(iS).padStart(2, "0") +
      "S"
    );
  }

  // ISO-8601 duration ("PT04H00M15S") -> "4H 00M 15S"
  function isoDuration(sIso) {
    if (!sIso) return sIso;
    var m = String(sIso).match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
    if (!m) return sIso;
    return durationHMS(
      parseInt(m[1] || "0", 10),
      parseInt(m[2] || "0", 10),
      parseInt(m[3] || "0", 10),
    );
  }

  // ISO-8601 duration ("PT11H48M36S") -> decimal hours, seconds included
  function isoToHours(sIso) {
    var m = String(sIso || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
    if (!m) return 0;
    return (
      parseInt(m[1] || "0", 10) +
      parseInt(m[2] || "0", 10) / 60 +
      parseInt(m[3] || "0", 10) / 3600
    );
  }

  // Decimal hours -> fixed-width text for the "99H 99M 99S" input mask ("06H 30M 15S")
  function hoursMask(vValue) {
    if (vValue === null || vValue === undefined || vValue === "") {
      return "";
    }
    var fValue = parseFloat(vValue);
    if (isNaN(fValue)) {
      return "";
    }
    var iTotalSec = Math.min(Math.round(fValue * 3600), 99 * 3600 + 3599);
    var pad = function (n) {
      return String(n).padStart(2, "0");
    };
    return (
      pad(Math.floor(iTotalSec / 3600)) +
      "H " +
      pad(Math.floor((iTotalSec % 3600) / 60)) +
      "M " +
      pad(iTotalSec % 60) +
      "S"
    );
  }

  // Decimal hours -> ISO-8601 duration with seconds ("PT06H30M15S")
  function toIsoDuration(vHours) {
    var iTotalSec = Math.round((parseFloat(vHours) || 0) * 3600);
    var pad = function (n) {
      return String(n).padStart(2, "0");
    };
    return (
      "PT" +
      pad(Math.floor(iTotalSec / 3600)) +
      "H" +
      pad(Math.floor((iTotalSec % 3600) / 60)) +
      "M" +
      pad(iTotalSec % 60) +
      "S"
    );
  }

  // "6H 30M 15S" | "6h30m" | "6:30:15" | "6:30" | "6.5" | "6" -> decimal hours (null if invalid)
  function parseHours(sInput) {
    var s = (sInput === null || sInput === undefined ? "" : String(sInput))
      .trim()
      .toUpperCase();
    if (s === "" || !/\d/.test(s.replace(/[HMS]/g, ""))) {
      if (/^[_HMS\s]*$/.test(s)) {
        return "";
      }
    }
    if (s.indexOf("_") > -1) {
      return null;
    }
    var m =
      s.match(/^(\d+)\s*H(?:\s*(\d+)\s*M)?(?:\s*(\d+)\s*S)?$/) ||
      s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (m) {
      return (
        parseInt(m[1], 10) +
        (parseInt(m[2] || "0", 10) || 0) / 60 +
        (parseInt(m[3] || "0", 10) || 0) / 3600
      );
    }
    m = s.match(/^(?:(\d+)\s*M)?(?:\s*(\d+)\s*S)?$/);
    if (m && (m[1] || m[2])) {
      return (parseInt(m[1] || "0", 10) * 60 + parseInt(m[2] || "0", 10)) / 3600;
    }
    if (/^\d*\.?\d+$/.test(s)) {
      return parseFloat(s);
    }
    return null;
  }

  return {
    qty: qty,
    hoursHMS: hoursHMS,
    toIsoDuration: toIsoDuration,
    hoursMask: hoursMask,
    isoToHours: isoToHours,
    isoDuration: isoDuration,
    parseHours: parseHours,

    qtyWithUnit: function (vValue, sUnit) {
      return qty(vValue) + " " + (sUnit || "");
    },
  };
});
