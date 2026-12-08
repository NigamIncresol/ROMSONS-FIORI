sap.ui.define(
  ["sap/ui/model/SimpleType", "sap/ui/model/ParseException", "./formatter"],
  function (SimpleType, ParseException, formatter) {
    "use strict";

    return SimpleType.extend("operatorassignment.model.HoursMaskType", {
      formatValue: function (vValue) {
        return formatter.hoursMask(vValue);
      },

      parseValue: function (sValue) {
        var vHours = formatter.parseHours(sValue);
        if (vHours === null) {
          throw new ParseException("Fill all digits, e.g. 06H 30M 00S");
        }
        return vHours;
      },

      validateValue: function () {},
    });
  },
);
