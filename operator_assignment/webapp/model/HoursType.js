sap.ui.define(
  ["sap/ui/model/SimpleType", "sap/ui/model/ParseException", "./formatter"],
  function (SimpleType, ParseException, formatter) {
    "use strict";

    return SimpleType.extend("operatorassignment.model.HoursType", {
      formatValue: function (vValue) {
        return formatter.hoursHMS(vValue);
      },

      parseValue: function (sValue) {
        var vHours = formatter.parseHours(sValue);
        if (vHours === null) {
          throw new ParseException("Enter hours like 6H 30M 15S, 6:30:15 or 6.5");
        }
        return vHours;
      },

      validateValue: function () {},
    });
  },
);
