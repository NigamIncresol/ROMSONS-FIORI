// Keeps QLY logins apart from production on the same domain.
// Only when the app is served from /QLY/, the login cookies are stored as
// qly_employeeId, qly_sessionId, qly_plant, qly_appIds. The app code keeps
// using the plain names. Elsewhere this file does nothing.
(function () {
    "use strict";
    if (!/^\/QLY\//i.test(window.location.pathname)) {
        return;
    }
    var PREFIX = "qly_";
    var NAMES = ["employeeId", "sessionId", "plant", "appIds", "username"];
    var oNative = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");

    Object.defineProperty(document, "cookie", {
        configurable: true,
        get: function () {
            var aResult = [];
            oNative.get.call(document).split(";").forEach(function (sPair) {
                var s = sPair.trim();
                var sName = s.split("=")[0];
                if (sName.indexOf(PREFIX) === 0) {
                    aResult.push(s.slice(PREFIX.length));
                } else if (s && NAMES.indexOf(sName) === -1) {
                    aResult.push(s);
                }
            });
            return aResult.join("; ");
        },
        set: function (sCookie) {
            var s = String(sCookie).trim();
            var sName = s.split("=")[0].trim();
            oNative.set.call(document, NAMES.indexOf(sName) === -1 ? s : PREFIX + s);
        }
    });
})();
