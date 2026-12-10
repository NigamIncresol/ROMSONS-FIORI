/* global QUnit */
QUnit.config.autostart = false;

sap.ui.require(["prodorderconfirmlistall/test/integration/AllJourneys"
], function () {
	QUnit.start();
});
