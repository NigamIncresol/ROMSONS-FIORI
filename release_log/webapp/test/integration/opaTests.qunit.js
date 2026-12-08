/* global QUnit */
QUnit.config.autostart = false;

sap.ui.require(["releaselog/test/integration/AllJourneys"
], function () {
	QUnit.start();
});
