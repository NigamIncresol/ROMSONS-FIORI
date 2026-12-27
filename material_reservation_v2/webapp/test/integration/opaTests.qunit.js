/* global QUnit */
QUnit.config.autostart = false;

sap.ui.require(["materialreservationv2/test/integration/AllJourneys"
], function () {
	QUnit.start();
});
