sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Fragment",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/SearchField",
    "sap/ui/core/HTML",
  ],
  function (
    Controller,
    Fragment,
    JSONModel,
    MessageBox,
    MessageToast,
    Dialog,
    Button,
    List,
    StandardListItem,
    SearchField,
    HTML,
  ) {
    "use strict";

    // Keep in step with Base_url in View1.controller.js
    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "jobcard_list",
    };

    var p2 = function (n) {
      return ("0" + n).slice(-2);
    };

    // Extracts the SAP error text from an API error response
    // ({ success:false, error:{ error:{ message:{value} } }, message }).
    function sapErrMsg(oXHR, sFallback) {
      var o = null;
      if (oXHR) {
        o = oXHR.responseJSON || null;
        if (!o && oXHR.responseText) {
          try {
            o = JSON.parse(oXHR.responseText);
          } catch (e) {
            o = null;
          }
        }
      }
      function txt(m) {
        if (!m) return "";
        if (typeof m === "string") return m;
        return typeof m.value === "string" ? m.value : "";
      }
      var sMsg = "";
      if (o && typeof o === "object") {
        var e1 = o.error && o.error.error ? o.error.error : o.error;
        if (e1 && typeof e1 === "object") {
          sMsg = txt(e1.message);
          if (!sMsg && e1.innererror && e1.innererror.errordetails) {
            e1.innererror.errordetails.some(function (d) {
              sMsg = txt(d && d.message);
              return !!sMsg;
            });
          }
        } else if (typeof o.error === "string") {
          sMsg = o.error;
        }
        sMsg = sMsg || txt(o.message);
      }
      return sMsg || sFallback;
    }

    // Shows API errors one at a time; identical messages already queued or
    // on screen are dropped so dialogs never stack or overwrite each other.
    var _aSapErrQ = [];
    function sapShowNextError() {
      var q = _aSapErrQ[0];
      if (!q) return;
      var o = Object.assign({}, q.o);
      var fnClose = o.onClose;
      o.onClose = function () {
        _aSapErrQ.shift();
        if (fnClose) fnClose.apply(this, arguments);
        sapShowNextError();
      };
      sap.m.MessageBox.error(q.s, o);
    }
    function sapShowError(oXHR, sFallback, oOpts) {
      var s = sapErrMsg(oXHR, sFallback);
      if (_aSapErrQ.some(function (q) { return q.s === s; })) return;
      _aSapErrQ.push({ s: s, o: oOpts || {} });
      if (_aSapErrQ.length === 1) sapShowNextError();
    }


    // Value help dialog with numbered pages (1 2 3 ...). The API returns
    // { values:[{key, text, info}], top, skip, has_more }; every page
    // and every search is fetched from the API with top / skip / search.
    function sapValueHelp(oOpts) {
      var PAGE_SIZE = 100;
      var iPage = 1;
      var iSeq = 0;
      var iTimer = null;
      var sQuery = "";
      var mSelected = {};
      (oOpts.selected || []).forEach(function (oSel) {
        mSelected[oSel.key] = oSel.text;
      });
      var fnMap =
        oOpts.map ||
        function (r) {
          return {
            key: String(r.key),
            title: String(r.key),
            desc: [r.text, r.info].filter(Boolean).join("  |  "),
          };
        };

      var oList = new sap.m.List({
        mode: oOpts.multi ? "MultiSelect" : "SingleSelectMaster",
        includeItemInSelection: true,
        noDataText: "No values found.",
      });
      var oPager = new sap.m.FlexBox({
        alignItems: "Center",
      });
      var oSearch = new sap.m.SearchField({
        width: "100%",
        placeholder: "Search...",
        liveChange: function (oEvent) {
          sQuery = (oEvent.getParameter("newValue") || "").trim();
          clearTimeout(iTimer);
          iTimer = setTimeout(function () {
            load(1);
          }, 350);
        },
      });

      function renderPager(iPages) {
        oPager.destroyItems();
        function addButton(sText, iTarget, bCurrent, bEnabled) {
          oPager.addItem(
            new sap.m.Button({
              text: sText,
              type: bCurrent ? "Emphasized" : "Transparent",
              enabled: bEnabled,
              press: function () {
                if (!bCurrent) load(iTarget);
              },
            }),
          );
        }
        addButton("‹", iPage - 1, false, iPage > 1);
        var iPrev = 0;
        for (var i = 1; i <= iPages; i++) {
          if (i !== 1 && i !== iPages && Math.abs(i - iPage) > 1) continue;
          if (i - iPrev > 1) oPager.addItem(new sap.m.Text({ text: "…" }));
          addButton(String(i), i, i === iPage, true);
          iPrev = i;
        }
        addButton("›", iPage + 1, false, iPage < iPages);
      }

      function render(oResp) {
        var aRows = Array.isArray(oResp)
          ? oResp
          : (oResp &&
              (oResp.values ||
                oResp.results ||
                oResp.result ||
                oResp.data ||
                oResp.response)) ||
            [];
        var sTyped = sQuery.toUpperCase();
        oList.destroyItems();
        aRows.forEach(function (oRow) {
          var o = fnMap(oRow);
          var oItem = new sap.m.StandardListItem({
            title: o.title,
            description: o.desc || "",
            selected: !!oOpts.multi && o.key in mSelected,
          });
          oItem.data("vh", { key: o.key, text: o.text, row: oRow, item: o });
          // Also narrow the page on screen in case the API ignores "search"
          if (oOpts.localFilter !== false) {
            oItem.setVisible(
              [o.key, o.title, o.desc].join(" ").toUpperCase().indexOf(sTyped) !==
                -1,
            );
          }
          oList.addItem(oItem);
        });
        // Only has_more decides whether a next page is offered
        renderPager(oResp && oResp.has_more ? iPage + 1 : iPage);
      }

      function load(iTarget) {
        var iReq = ++iSeq;
        var oParams = { top: PAGE_SIZE, skip: (iTarget - 1) * PAGE_SIZE };
        if (sQuery) oParams.search = sQuery;
        oDialog.setBusy(true);
        oOpts.request(oParams).then(
          function (oResp) {
            if (iReq !== iSeq) return;
            iPage = iTarget;
            render(oResp);
            oDialog.setBusy(false);
          },
          function (oXHR) {
            if (iReq !== iSeq) return;
            oDialog.setBusy(false);
            sapShowError(oXHR, "Could not load the value help.");
          },
        );
      }

      if (oOpts.multi) {
        oList.attachSelectionChange(function (oEvent) {
          oEvent.getParameter("listItems").forEach(function (oItem) {
            var o = oItem.data("vh");
            if (oItem.getSelected()) mSelected[o.key] = o.text;
            else delete mSelected[o.key];
          });
        });
      } else {
        oList.attachSelectionChange(function (oEvent) {
          var o = oEvent.getParameter("listItem").data("vh");
          oDialog.close();
          oOpts.onSelect(o.item, o.row);
        });
      }

      var aButtons = [];
      if (oOpts.multi) {
        aButtons.push(
          new sap.m.Button({
            text: "OK",
            type: "Emphasized",
            press: function () {
              oDialog.close();
              oOpts.onOk(mSelected);
            },
          }),
        );
      }
      if (oOpts.onClear) {
        aButtons.push(
          new sap.m.Button({
            text: "Clear",
            press: function () {
              oDialog.close();
              oOpts.onClear();
            },
          }),
        );
      }
      aButtons.push(
        new sap.m.Button({
          text: "Cancel",
          press: function () {
            oDialog.close();
          },
        }),
      );

      var oDialog = new sap.m.Dialog({
        title: oOpts.title,
        contentWidth: "420px",
        contentHeight: "60vh",
        subHeader: new sap.m.Bar({ contentMiddle: [oSearch] }),
        content: [oList],
        // page numbers on the left, dialog buttons on the right
        footer: new sap.m.Toolbar({
          content: [oPager, new sap.m.ToolbarSpacer()].concat(aButtons),
        }),
        afterClose: function () {
          clearTimeout(iTimer);
          iSeq++;
          if (oOpts.afterClose) oOpts.afterClose();
          oDialog.destroy();
        },
      });
      if (oOpts.view) oOpts.view.addDependent(oDialog);
      oDialog.open();
      load(1);
    }

    // request() for sapValueHelp when the value help is a plain GET url
    function sapF4Request(sUrl, oHeaders) {
      return function (oParams) {
        return $.ajax({
          url: sUrl + (sUrl.indexOf("?") > -1 ? "&" : "?") + $.param(oParams),
          method: "GET",
          headers: oHeaders || ngrokHeaders,
          dataType: "json",
        });
      };
    }

    return Controller.extend("jobcardlist.controller.JobCardLog", {
      onInit: function () {
        this.getView().setModel(
          new JSONModel({
            logs: [],
            summary: { total: 0, active: 0, deleted: 0 },
          }),
          "logModel",
        );

        this.getOwnerComponent()
          .getRouter()
          .getRoute("RouteJobCardLog")
          .attachPatternMatched(this._loadJobCardVersions, this);
      },

      /**
       * Returns to the job card list.
       */
      onNavBack: function () {
        this.getOwnerComponent().getRouter().navTo("RouteView1");
      },

      /**
       * Opens the operators of the pressed job card version in a dialog.
       */
      onViewOperators: function (oEvent) {
        var oContext = oEvent.getSource().getBindingContext("logModel");

        if (!this._pOperatorsDialog) {
          this._pOperatorsDialog = Fragment.load({
            id: this.getView().getId(),
            name: "jobcardlist.view.OperatorsDialog",
            controller: this,
          }).then(
            function (oDialog) {
              this.getView().addDependent(oDialog);
              return oDialog;
            }.bind(this),
          );
        }

        this._pOperatorsDialog.then(function (oDialog) {
          oDialog.setBindingContext(oContext, "logModel");
          oDialog.open();
        });
      },

      onCloseOperatorsDialog: function () {
        this._pOperatorsDialog.then(function (oDialog) {
          oDialog.close();
        });
      },

      // ─────────────────────────────────────────────────────────────
      // FILTERS
      // ─────────────────────────────────────────────────────────────

      onApplyLogFilters: function () {
        this._applyLogFilters();
      },

      onSearchLog: function (oEvent) {
        this._sSearchQuery = (oEvent.getParameter("newValue") || "")
          .trim()
          .toUpperCase();
        this._applyLogFilters();
      },

      // ─────────────────────────────────────────────────────────────
      // SCAN (scanner field + camera)
      // ─────────────────────────────────────────────────────────────

      /**
       * Dedicated scanner field: a hardware/QR scanner types the payload and
       * sends Enter, which fires `change`. Applies the filters from it, then
       * empties and refocuses the field for the next scan.
       */
      onScanInputChange: function (oEvent) {
        var sValue = (oEvent.getParameter("value") || "").trim();
        if (!sValue) {
          return;
        }
        this._processQrScanResult(sValue);
      },

      _focusScanInput: function () {
        setTimeout(
          function () {
            var oInput = this.byId("scanInput");
            if (oInput) {
              oInput.focus();
            }
          }.bind(this),
          500,
        );
      },

      /** Camera scan (html5-qrcode, loaded globally in index.html). */
      onScanJobCard: function () {
        var that = this;

        if (typeof Html5Qrcode === "undefined") {
          MessageBox.error("QR scanner library failed to load.");
          return;
        }

        var oDialog = new Dialog({
          title: "Scan Job Card QR Code",
          contentWidth: "26rem",
          content: [
            new HTML({
              content: "<div id='qrReaderRegion' style='width:100%;'></div>",
            }),
          ],
          endButton: new Button({
            text: "Cancel",
            type: "Reject",
            press: function () {
              oDialog.close();
            },
          }),
          afterOpen: function () {
            that._startQrScanner(oDialog);
          },
          afterClose: function () {
            that._stopQrScanner();
            oDialog.destroy();
          },
        });

        oDialog.open();
      },

      _startQrScanner: function (oDialog) {
        var that = this;
        var bHandled = false;

        this._oHtml5QrCode = new Html5Qrcode("qrReaderRegion");

        this._oHtml5QrCode
          .start(
            { facingMode: "environment" },
            { fps: 10, qrbox: 250 },
            function (sDecodedText) {
              if (bHandled) {
                return;
              }
              bHandled = true;
              that._stopQrScanner();
              oDialog.close();
              that._processQrScanResult(sDecodedText);
            },
            function () {
              // ignore per-frame decode failures
            },
          )
          .catch(function (oError) {
            MessageBox.error("Unable to access camera: " + oError);
          });
      },

      _stopQrScanner: function () {
        if (!this._oHtml5QrCode) {
          return;
        }
        var oScanner = this._oHtml5QrCode;
        this._oHtml5QrCode = null;
        oScanner
          .stop()
          .then(function () {
            oScanner.clear();
          })
          .catch(function () {
            // scanner may already be stopped
          });
      },

      /**
       * Validates the scanned payload ({"Order No":"...","Shift Date":
       * "DD.MM.YYYY","Shift ID":"..."}), fills Order / Shift / Shift Date
       * and applies the filters. Any other format shows an error.
       */
      _processQrScanResult: function (sDecodedText) {
        var oData;
        try {
          oData = JSON.parse(sDecodedText);
        } catch (e) {
          oData = null;
        }

        var sOrderNo = oData && oData["Order No"];
        var sShiftDate = oData && oData["Shift Date"];
        var sShiftId = oData && oData["Shift ID"];

        if (
          !oData ||
          !sOrderNo ||
          !sShiftId ||
          !/^\d{2}\.\d{2}\.\d{4}$/.test(sShiftDate || "")
        ) {
          MessageBox.error("Invalid QR scanned.");
          this.byId("scanInput").setValue("");
          this._focusScanInput();
          return;
        }

        this.byId("orderFilter").setValue(String(sOrderNo).replace(/^0+/, ""));
        this.byId("shiftFilter").setValue(sShiftId);
        this.byId("dateFilter").setValue(sShiftDate);

        this._applyLogFilters();

        if (this.getView().getModel("logModel").getProperty("/logs").length === 0) {
          MessageToast.show("No log entry matches the scanned QR code.");
        }

        this.byId("scanInput").setValue("");
        this._focusScanInput();
      },

      onClearLogFilters: function () {
        ["orderFilter", "houseFilter", "shiftFilter", "dateFilter", "statusFilter"].forEach(
          function (sId) {
            this.byId(sId).setValue("");
          }.bind(this),
        );
        this._applyLogFilters();
      },

      /**
       * Filters the loaded job card versions by Order / House / Shift /
       * Shift Date / Status and refreshes the table and summary counts.
       */
      _applyLogFilters: function () {
        var val = function (sId) {
          return (this.byId(sId).getValue() || "").trim().toUpperCase();
        }.bind(this);
        var strip0 = function (s) {
          return (s || "").replace(/^0+/, "");
        };

        var sOrder = strip0(val("orderFilter"));
        var sHouse = val("houseFilter");
        var sShift = val("shiftFilter");
        var sDate = val("dateFilter");
        var sStatus = val("statusFilter");
        var sQuery = this._sSearchQuery || "";

        var aLogs = (this._aAllLogs || []).filter(function (o) {
          var sHaystack = [
            o.jobCardNo,
            o.order,
            o.material,
            o.materialDesc,
            o.batch,
            o.houseId,
            o.houseDesc,
            o.shiftId,
            o.shiftDate,
            o.statusText,
            o.supervisor,
            o.createdBy,
            o.deletedBy,
          ]
            .concat(
              (o.items || []).map(function (i) {
                return i.operatorName + " " + i.operatorId;
              }),
            )
            .join(" ")
            .toUpperCase();

          return (
            (!sQuery || sHaystack.indexOf(sQuery) !== -1) &&
            (!sOrder || strip0(o.order).toUpperCase().indexOf(sOrder) !== -1) &&
            (!sHouse || (o.houseId || "").toUpperCase() === sHouse) &&
            (!sShift || (o.shiftId || "").toUpperCase() === sShift) &&
            (!sDate || o.shiftDate === sDate) &&
            (!sStatus || (o.status || "").toUpperCase() === sStatus)
          );
        });

        var oLogModel = this.getView().getModel("logModel");
        oLogModel.setProperty("/logs", aLogs);
        oLogModel.setProperty("/summary", {
          total: aLogs.length,
          active: aLogs.filter(function (o) {
            return o.status === "ACTIVE";
          }).length,
          deleted: aLogs.filter(function (o) {
            return o.status === "DELETED";
          }).length,
        });
      },

      // ─────────────────────────────────────────────────────────────
      // VALUE HELPS (F4, app id "jobcard_versions")
      // ─────────────────────────────────────────────────────────────

      onOrderValueHelp: function (oEvent) {
        this._openValueHelp(
          "orders_with_jobcard_versions",
          "Order",
          oEvent.getSource(),
        );
      },

      onHouseValueHelp: function (oEvent) {
        this._openValueHelp("houses", "House", oEvent.getSource());
      },

      onShiftValueHelp: function (oEvent) {
        this._openValueHelp("shifts", "Shift", oEvent.getSource());
      },

      onShiftDateValueHelp: function (oEvent) {
        this._openValueHelp(
          "shift_dates_jobcard_versions",
          "Shift Date",
          oEvent.getSource(),
          true,
        );
      },

      onStatusValueHelp: function (oEvent) {
        this._openValueHelp(
          "jobcard_version_statuses",
          "Status",
          oEvent.getSource(),
        );
      },

      _f4Url: function (sHelpId) {
        var oCookies = this._parseCookies();
        return (
          Base_url +
          "/api/f4/jobcard_versions/" +
          sHelpId +
          "?" +
          $.param({
            empid: oCookies["employeeId"],
            sesid: oCookies["sessionId"],
            plant: oCookies["plant"],
            employeeId: oCookies["employeeId"],
            sessionId: oCookies["sessionId"],
          })
        );
      },

      /**
       * Searchable value-help dialog. Writes the picked key (or the text,
       * when bTextOnly) into the input.
       */
      _openValueHelp: function (sHelpId, sTitle, oInput, bTextOnly) {
        sapValueHelp({
          view: this.getView(),
          title: sTitle,
          request: sapF4Request(this._f4Url(sHelpId)),
          map: function (r) {
            var sKey = String(
              bTextOnly ? r.text : r.key !== undefined ? r.key : "",
            );
            return {
              key: sKey,
              title: sKey,
              desc: bTextOnly ? "" : r.text || "",
            };
          },
          onSelect: function (oItem) {
            oInput.setValue(oItem.key);
          },
        });
      },

      /**
       * GET /api/productionOrder/getJobCardVersions/{employeeId}/{plant}/{sessionId}
       * and show the job card versions, each with its operators.
       */
      _loadJobCardVersions: function () {
        var oCookies = this._parseCookies();
        var sEmployeeId = oCookies["employeeId"];
        var sPlant = oCookies["plant"];
        var sSessionId = oCookies["sessionId"];

        if (!sEmployeeId || !sPlant || !sSessionId) {
          MessageBox.error("Session not found. Please log in again.");
          return;
        }

        var sUrl =
          Base_url +
          "/api/productionOrder/getJobCardVersions/" +
          encodeURIComponent(sEmployeeId) +
          "/" +
          encodeURIComponent(sPlant) +
          "/" +
          encodeURIComponent(sSessionId);

        var oPage = this.byId("logPage");
        oPage.setBusy(true);

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("🟢 Job Card Versions response:", oResponse);

            var aRows = Array.isArray(oResponse)
              ? oResponse
              : oResponse.results || oResponse.result || oResponse.d || [];

            this._aAllLogs = aRows.map(this._mapVersion.bind(this));
            this._applyLogFilters();
            this._focusScanInput();
          }.bind(this),
          error: function (oXhr) {
            console.error("🔴 Job Card Versions error:", oXhr);
            var sMsg =
              (oXhr.responseJSON &&
                (oXhr.responseJSON.message || oXhr.responseJSON.error)) ||
              "Failed to load job card log.";
            sapShowError(oXhr, typeof sMsg === "string" ? sMsg : "Failed to load job card log.");
          },
          complete: function () {
            oPage.setBusy(false);
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // MAPPING / FORMATTING
      // ─────────────────────────────────────────────────────────────

      /** One job card version, with its operator items. */
      _mapVersion: function (o) {
        var aItems = ((o.npToItems && o.npToItems.results) || []).map(
          this._mapItem.bind(this),
        );

        return {
          jobCardNo: o.Jbcrd || "",
          version: o.Jcseq || "",
          order: o.Aufnr || "",
          material: o.Matnr || "",
          materialDesc: o.Maktx || "",
          batch: o.Charg || "",
          houseId: o.HouseId || "",
          houseDesc: o.HouseDesc || "",
          shiftId: o.Shfid || "",
          shiftDate: this._fmtDate(o.Shtdt),
          status: o.Status || "",
          statusText: o.StatusText || o.Status || "",
          isLatest: o.IsLatest ? "Yes" : "No",
          supervisor: this._nameAndId(o.SupvName, o.SupvEmpid),
          createdBy: o.CreatedBy || "",
          createdOn: this._fmtDateTime(o.CreatedDate, o.CreatedTime),
          deletedBy: this._nameAndId(o.DeletedName, o.DeletedEmpid),
          deletedOn: this._fmtDateTime(o.DeletedDate, o.DeletedTime),
          planHrs: this._fmtDuration(o.PlanHrs, false),
          operCnt: o.OperCnt !== undefined ? o.OperCnt : aItems.length,
          items: aItems,
        };
      },

      /** One operator assignment of a job card version. */
      _mapItem: function (i) {
        return {
          operation: i.Vornr || "",
          operatorId: i.OperEmpid || "",
          operatorName: i.OperName || "",
          workCenter: i.WorkCenter || "",
          workCenterText: i.WorkCenterText || i.Ltxa1 || "",
          department: i.Department ? i.Department + " - " + ((i.DepartmentDesc || i.departmentDesc || "").trim() || "NA") : "",
          planHrs: this._fmtDuration(i.Plnhrs, false),
          targetQty: [i.Tgtqty, i.Meins].filter(Boolean).join(" "),
          confirmedQty: [i.Cnfqty, i.Meins].filter(Boolean).join(" "),
          status: i.Status || "",
          createdBy: i.CreatedBy || "",
          createdOn: this._fmtDateTime(i.CreatedDate, i.CreatedTime),
          changedBy: i.ChangedBy || "",
          changedOn: this._fmtDateTime(i.ChangedDate, i.ChangedTime),
        };
      },

      _nameAndId: function (sName, sId) {
        if (sName && sId) {
          return sName + " (" + sId + ")";
        }
        return sName || sId || "";
      },

      /** "/Date(ms)/" -> dd.MM.yyyy (UTC), "" if empty. */
      _fmtDate: function (vDate) {
        var a = typeof vDate === "string" && /\/Date\((-?\d+)\)\//.exec(vDate);
        if (!a) {
          return "";
        }
        var d = new Date(parseInt(a[1], 10));
        return (
          p2(d.getUTCDate()) +
          "." +
          p2(d.getUTCMonth() + 1) +
          "." +
          d.getUTCFullYear()
        );
      },

      /** OData date + ISO time ("PT11H42M06S") -> dd.MM.yyyy HH:mm:ss. */
      _fmtDateTime: function (vDate, sTime) {
        var sDate = this._fmtDate(vDate);
        if (!sDate) {
          return "";
        }
        var sT = this._fmtDuration(sTime, false);
        return sT ? sDate + " " + sT : sDate;
      },

      /** "PT04H30M00S" -> "04:30:00", or "04:30" when bShort. */
      _fmtDuration: function (sDuration, bShort) {
        var a = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(sDuration || "");
        if (!a) {
          return "";
        }
        var sHm = p2(a[1] || 0) + ":" + p2(a[2] || 0);
        return bShort ? sHm : sHm + ":" + p2(a[3] || 0);
      },

      _parseCookies: function () {
        return document.cookie.split(";").reduce(function (acc, s) {
          var a = s.trim().split("=");
          if (a.length >= 2) {
            acc[decodeURIComponent(a[0])] = decodeURIComponent(
              a.slice(1).join("="),
            );
          }
          return acc;
        }, {});
      },
    });
  },
);
