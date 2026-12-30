sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageBox",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/HTML",
    "sap/m/Dialog",
  ],
  (Controller, MessageBox, JSONModel, HTML, Dialog) => {
    "use strict";

    // TODO: point these at the real backend / login app for this environment.
    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    const Login_Url = "http://localhost:9000/index.html";
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp";
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";

    // CheckId of the quantity rule that governs Goods Movement quantities
    const QTY_RULE_GOODS_MOVEMENT = "CONF_PROP";

    // Order type for which the user is asked for Actual Cycle Time (besides mould orders)
    const ORDER_TYPE_CYCLE_TIME_REQUIRED = "ZSTL";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "order_confirm",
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

    return Controller.extend("productionconfirmation.controller.View1", {
      // ── Formatters ──────────────────────────────────────────────────
      // Converts an ISO-8601 duration ("PT02H30M00S") into "HH:MM" for
      // display; returns the raw value unchanged if it doesn't match.
      formatDuration: function (sDuration) {
        if (!sDuration) {
          return "";
        }
        var oMatch = sDuration.toString().match(/PT(\d+)H(\d+)M(\d+)S/);
        if (!oMatch) {
          return sDuration;
        }
        var sHours = oMatch[1].padStart(2, "0");
        var sMinutes = oMatch[2].padStart(2, "0");
        return sHours + ":" + sMinutes;
      },

      // Converts an ISO-8601 duration ("PT00H00M00S") into "HH:MM:SS" for
      // display; returns the raw value unchanged if it doesn't match.
      formatDurationHMS: function (sDuration) {
        if (!sDuration) {
          return "";
        }
        var oMatch = sDuration.toString().match(/PT(\d+)H(\d+)M(\d+)S/);
        if (!oMatch) {
          return sDuration;
        }
        var sHours = oMatch[1].padStart(2, "0");
        var sMinutes = oMatch[2].padStart(2, "0");
        var sSeconds = oMatch[3].padStart(2, "0");
        return sHours + ":" + sMinutes + ":" + sSeconds;
      },

      // Formats a quantity for use in a URL path segment: whole numbers
      // pass through as-is, decimal quantities get 3 decimal places and a
      // trailing "m" (e.g. 0.298 -> "0.298m"), matching the yield format.
      _formatQtyForUrl: function (vQty) {
        var fQty = parseFloat(vQty);
        if (isNaN(fQty)) {
          return vQty;
        }
        if (fQty % 1 !== 0) {
          return fQty.toFixed(3) + "m";
        }
        return String(fQty);
      },

      // Converts "yyyy-MM-dd" into OData's "/Date(<ms>)/" JSON format.
      _toODataDate: function (sDate) {
        if (!sDate) {
          return null;
        }
        var oDate = new Date(sDate + "T00:00:00Z");
        return "/Date(" + oDate.getTime() + ")/";
      },

      // "PT06H30M15S" -> seconds (0 when blank or unparseable).
      _isoDurationToSeconds: function (sDuration) {
        var m = String(sDuration || "").match(
          /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/,
        );
        return m
          ? (parseInt(m[1], 10) || 0) * 3600 +
              (parseInt(m[2], 10) || 0) * 60 +
              (parseInt(m[3], 10) || 0)
          : 0;
      },

      // "HH:mm:ss" (or "HH:mm") -> seconds; NaN when blank or malformed.
      _timeToSeconds: function (sTime) {
        var m = String(sTime || "").match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
        return m
          ? parseInt(m[1], 10) * 3600 +
              parseInt(m[2], 10) * 60 +
              (parseInt(m[3], 10) || 0)
          : NaN;
      },

      // Returns an error message when sTime lies outside the mould order's
      // Min Cycle Time .. Max Cycle Time (inclusive), or "" when it is
      // acceptable. Only the order's MinCycleTime / MaxCycleTime are used.
      // A bound the order does not provide at all (missing / not an ISO
      // duration) is not enforced; a provided value of 00:00:00 is enforced
      // like any other.
      _checkCycleTimeRange: function (sTime) {
        var oOrder = this.getView().getModel("productionOrderModel");
        var iValue = this._timeToSeconds(sTime);
        if (isNaN(iValue)) {
          return "Actual Cycle Time must be in HH:MM:SS format.";
        }

        var fnBound = function (sIso) {
          return /^PT\d/.test(String(sIso || ""))
            ? this._isoDurationToSeconds(sIso)
            : null;
        }.bind(this);

        var sMin = oOrder.getProperty("/MinCycleTime");
        var sMax = oOrder.getProperty("/MaxCycleTime");
        var iMin = fnBound(sMin);
        var iMax = fnBound(sMax);

        if ((iMin !== null && iValue < iMin) || (iMax !== null && iValue > iMax)) {
          var sMinText = this.formatDurationHMS(sMin);
          var sMaxText = this.formatDurationHMS(sMax);
          var sRange;
          if (iMin !== null && iMax !== null) {
            sRange =
              "between Min Cycle Time (" + sMinText +
              ") and Max Cycle Time (" + sMaxText + ")";
          } else if (iMin !== null) {
            sRange = "at least the Min Cycle Time (" + sMinText + ")";
          } else {
            sRange = "at most the Max Cycle Time (" + sMaxText + ")";
          }
          return "Actual Cycle Time (" + sTime + ") must be " + sRange + ".";
        }
        return "";
      },

      // Converts "HH:MM" or "HH:MM:SS" into an ISO-8601 duration
      // ("PT06H00M00S").
      _toIsoDuration: function (sTime) {
        if (!sTime) {
          return "PT00H00M00S";
        }
        var aParts = sTime.split(":");
        var sHours = (aParts[0] || "0").padStart(2, "0");
        var sMinutes = (aParts[1] || "0").padStart(2, "0");
        var sSeconds = (aParts[2] || "0").padStart(2, "0");
        return "PT" + sHours + "H" + sMinutes + "M" + sSeconds + "S";
      },

      // Builds the "Activity Details" list: one row per activityType1-6
      // (from oLabelSource, e.g. npToOperation) that actually has a value,
      // paired with its ConfActivity{n}/ConfActiUnit{n} value+unit — taken
      // from oValueSource if given (e.g. the activitydetails API response),
      // otherwise from oLabelSource itself.
      _buildActivityList: function (oLabelSource, oValueSource) {
        oValueSource = oValueSource || oLabelSource;
        var aActivities = [];
        for (var i = 1; i <= 6; i++) {
          var sLabel = oLabelSource["activityType" + i];
          if (!sLabel) {
            continue;
          }
          var sValue = oValueSource["ConfActivity" + i] || "0";
          var sUnit = oValueSource["ConfActiUnit" + i] || "";
          aActivities.push({
            label: sLabel,
            value: sValue,
            unit: sUnit,
            valueFmt: sUnit ? sValue + " " + sUnit : sValue,
          });
        }
        return aActivities;
      },

      // ── Init ────────────────────────────────────────────────────────
      onInit: function () {
        this._oMaterialBatches = {};
        this._oConsumptionContext = null;
        this._bBatchDraftSaved = false;
        this._aDraftSelectedKeys = null;
        this._fLastActivityYield = null;
        this._sScannedJobCardId = null;

        var oLogo = this.byId("appLogo");
        if (oLogo) {
          var sLogoUrl = sap.ui.require.toUrl(
            "productionconfirmation/images/logoNew.svg",
          );
          oLogo.setSrc(sLogoUrl);
        }

        var bValid = this._enforceSession();
        if (bValid) {
          this._startSessionCheck();
          var oCookies = this._parseCookies();
          this.getView().setModel(
            new JSONModel({
              employeeId: oCookies["employeeId"],
              plant: oCookies["plant"],
            }),
            "appModel",
          );
        }

        const oUrlParams = new URLSearchParams(window.location.search);
        const sOrderId = oUrlParams.get("order");
        const sUrlDate = oUrlParams.get("date");
        const sUrlShift = oUrlParams.get("shift");

        var sToday = new Date().toISOString().split("T")[0];
        var sFilterDate = sUrlDate || sToday;

        this.getView().setModel(
          new JSONModel({
            filterOrder: sOrderId || "",
            filterDate: sFilterDate,
            filterShift: sUrlShift || "",
            filterOperation: "",
            operationEnabled: false,
            operationDetailLoaded: false,
            selectedOperatorLabel: "",
            orderLoaded: false,
            filtersDirty: false,
            confirmationTotals: { yieldQty: 0, reworkQty: 0, scrapQty: 0 },
          }),
          "viewModel",
        );

        this.getView().setModel(
          new JSONModel({ results: [] }),
          "operationListModel",
        );

        this.getView().setModel(
          new JSONModel({ order: "", houseId: "", houseDesc: "" }),
          "productionOrderModel",
        );

        this.getView().setModel(new JSONModel({ items: [] }), "jobCardModel");

        this.getView().setModel(new JSONModel({}), "operationDetailModel");

        this.getView().setModel(
          new JSONModel({ results: [] }),
          "operatorAssignmentModel",
        );

        this.getView().setModel(
          new JSONModel({ results: [] }),
          "confirmationTableModel",
        );

        this.getView().setModel(
          new JSONModel({ results: [] }),
          "consumptionModel",
        );

        this.getView().setModel(new JSONModel({ results: [] }), "batchModel");

        this.getView().setModel(
          new JSONModel({
            itemNo: "",
            material: "",
            materialDesc: "",
            quantity: 0,
            unit: "",
            totalSplitQty: 0,
          }),
          "batchContextModel",
        );

        this.getView().setModel(
          new JSONModel({
            postingDate: sToday,
            execStrtDt: "",
            execStrtTm: "",
            execEndDt: "",
            execEndTm: "",
            breakTime: "",
            breakTimeUnit: "HR",
            confirmationText: "",
            actualCavityNo: "",
            actualCycleTime: "",
            numberOfShots: "",
          }),
          "confirmationHeaderModel",
        );

        this.getView().setModel(
          new JSONModel({ results: [] }),
          "shiftListModel",
        );
        this._loadQtyRules();
        this._loadShiftList(
          function () {
            if (sOrderId && sUrlDate && sUrlShift) {
              this._applyFilters(sOrderId, sFilterDate, sUrlShift);
            }
          }.bind(this),
        );
      },

      // Exec Start / End Time inputs use a fixed "--:--:--" mask so only HH:mm:ss
      // can be typed. The mask guarantees the shape; here the ranges are
      // checked (HH 00-23, mm / ss 00-59). A blank or half-filled value is
      // cleared (blank is allowed - the field is optional).
      onExecTimeChange: function (oEvent) {
        this._validateMaskedTime(oEvent.getSource());
      },

      // Clears a masked time input (control and bound model value).
      _clearMaskedTime: function (oInput) {
        oInput.setValue("");
        var oBinding = oInput.getBinding("value");
        if (oBinding) { oBinding.setValue(""); }
      },

      // Checks a "--:--:--" masked input. Returns true only for a complete,
      // in-range HH:mm:ss value; a blank value is cleared (false, no
      // message); an invalid one is cleared with an error (false).
      _validateMaskedTime: function (oInput) {
        var sVal = String(oInput.getValue() || "");
        if (sVal === "" || /^[-:]*$/.test(sVal)) {
          this._clearMaskedTime(oInput);
          return false;
        }
        var m = /^(\d{2}):(\d{2}):(\d{2})$/.exec(sVal);
        if (!m || +m[1] > 23 || +m[2] > 59 || +m[3] > 59) {
          this._clearMaskedTime(oInput);
          MessageBox.error(
            "Enter the time as HH:mm:ss (00:00:00 to 23:59:59), for example 09:30:00.",
            { title: "Invalid Time" },
          );
          return false;
        }
        return true;
      },

      // Quantity rules for the logged-in employee. The app id travels in the
      // "x-rk-appid" header (part of ngrokHeaders). Response is only logged.
      _loadQtyRules: function () {
        var o = this._getSessionParams();
        $.ajax({
          url:
            Base_url +
            "/api/employeeinfo/qtyrules/" +
            encodeURIComponent(o.employeeId) +
            "/" +
            encodeURIComponent(o.sessionId),
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Qty rules:", oResponse);
            var aRules = (oResponse && oResponse.results) || [];
            var oRule = aRules.filter(function (r) {
              return r.CheckId === QTY_RULE_GOODS_MOVEMENT;
            })[0];
            this._setGoodsMovementRule(oRule);
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load quantity rules.");
            console.log("Qty rules error:", oXHR, sStatus, sError);
          },
        });
      },

      // Goods Movement quantity rule (CheckId CONF_PROP):
      //  NoLimit = "X"  -> any quantity may be entered
      //  otherwise      -> quantity <= required qty + TolPct %
      // No rule loaded -> no cap (previous behaviour).
      _setGoodsMovementRule: function (oRule) {
        var bNoLimit = !!oRule && String(oRule.NoLimit).toUpperCase() === "X";
        var fTol = oRule ? parseFloat(oRule.TolPct) || 0 : 0;
        var sMsg = "";
        if (oRule) {
          sMsg = bNoLimit
            ? "No quantity limit applies: the required quantity is filled in by default, but you may enter a higher quantity if needed."
            : fTol > 0
              ? "Quantity cannot exceed the required quantity by more than " + fTol + "%."
              : "Quantity cannot exceed the required quantity.";
        }
        this._oGoodsMovementRule = oRule
          ? { noLimit: bNoLimit, tolPct: fTol }
          : null;
        this.getView().setModel(new JSONModel({ message: sMsg }), "qtyRuleModel");
      },

      // Fetches the plant's shift list to populate the Shift dropdown.
      _loadShiftList: function (fnCallback) {
        var oSession = this._getSessionParams();
        var sUrl =
          Base_url +
          "/api/operatorAssignment/getShiftList/" +
          oSession.employeeId +
          "/" +
          oSession.plant +
          "/" +
          oSession.sessionId;

        var fnParseDuration = function (s) {
          var h = parseInt((s.match(/(\d+)H/) || [])[1] || 0, 10);
          var m = parseInt((s.match(/(\d+)M/) || [])[1] || 0, 10);
          return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
        };

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Shift list:", oResponse);
            var aResults = (oResponse.results || [])
              .map(function (o) {
                var oItem = Object.assign({}, o);
                delete oItem.__metadata;
                oItem.startTimeFmt = fnParseDuration(oItem.StartTime || "");
                oItem.endTimeFmt = fnParseDuration(oItem.EndTime || "");
                return oItem;
              })
              .sort(function (a, b) {
                return a.startTimeFmt.localeCompare(b.startTimeFmt);
              });
            this.getView().setModel(
              new JSONModel({ results: aResults }),
              "shiftListModel",
            );
            if (fnCallback) {
              fnCallback();
            }
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Shift list.");
            console.log("Shift list error:", oXHR, sStatus, sError);
            if (fnCallback) {
              fnCallback();
            }
          },
        });
      },

      // ── Cookie / session helpers ───────────────────────────────────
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

      _getSessionParams: function () {
        var oCookies = this._parseCookies();
        return {
          employeeId: oCookies["employeeId"],
          plant: oCookies["plant"],
          sessionId: oCookies["sessionId"],
        };
      },

      // ── Session enforcement (redirects to login if cookies missing) ──
      _enforceSession: function () {
        var oCookies = this._parseCookies();
        var aMissing = ["employeeId", "sessionId", "plant"].filter(
          function (k) {
            return !oCookies[k];
          },
        );
        // Check app authorization via appIds cookie
        var sAppIds = oCookies["appIds"] || "";
        var aAppIds = sAppIds.split(",").map(function (s) { return s.trim(); });
        var bAuthorized = aAppIds.indexOf("order_confirm") !== -1;

        if (aMissing.length === 0 && bAuthorized) {
          return true;
        }

        this.getView().setVisible(false);

        if (!document.getElementById("unauthCSS")) {
          var oStyle = document.createElement("style");
          oStyle.id = "unauthCSS";
          oStyle.textContent = [
            ".unauthDialog{border-radius:16px!important;overflow:hidden!important;box-shadow:0 32px 80px rgba(0,0,0,.28)!important;border:none!important;}",
            ".unauthDialog .sapMDialogFooter{display:none!important}",
            ".unauthDialog .sapMDialogScroll{padding:0!important}",
            ".unauth-body{display:flex;flex-direction:column;align-items:center;padding:48px 36px 44px;background:#ffffff;font-family:'72','72full',Arial,sans-serif;text-align:center;position:relative;overflow:hidden;}",
            ".unauth-body::before{content:'';position:absolute;top:0;left:0;right:0;height:5px;background:linear-gradient(90deg,#a50000,#e00000,#ff4d4d);}",
            ".unauth-body::after{content:'';position:absolute;top:-40px;right:-40px;width:180px;height:180px;border-radius:50%;background:radial-gradient(circle,rgba(220,0,0,.06) 0%,transparent 70%);pointer-events:none;}",
            ".unauth-icon-wrap{width:80px;height:80px;border-radius:50%;background:#fff0f0;border:2px solid rgba(187,0,0,.2);display:flex;align-items:center;justify-content:center;margin-bottom:24px;animation:unauthPulse 2.6s ease-in-out infinite;position:relative;z-index:1;}",
            ".unauth-icon{font-size:34px;color:#bb0000;line-height:1;user-select:none}",
            "@keyframes unauthPulse{0%,100%{box-shadow:0 0 0 0 rgba(187,0,0,.18)}50%{box-shadow:0 0 0 12px rgba(187,0,0,0)}}",
            ".unauth-title{font-size:22px;font-weight:700;color:#aa0000;letter-spacing:-.4px;margin-bottom:10px;line-height:1.2;}",
            ".unauth-subtitle{font-size:15px;font-weight:600;color:#333333;margin-bottom:10px;line-height:1.4;}",
            ".unauth-hint{font-size:13px;color:#777777;line-height:1.6;max-width:260px;margin-top:4px;}",
            ".unauth-divider{width:40px;height:3px;border-radius:2px;background:linear-gradient(90deg,#e00000,#ff6666);margin:20px auto 0;}",
          ].join("");
          document.head.appendChild(oStyle);
        }

        var sTitle, sSubtitle, sHint, sFooter;
        if (aMissing.length > 0) {
          sTitle    = "Unauthorized";
          sSubtitle = "Invalid Login Session";
          sHint     = "Re-login to continue using the app";
          sFooter   = "<a href='" + Login_Url + "' style='margin-top:24px;display:inline-block;padding:10px 28px;background:#e00000;color:#fff;border-radius:8px;font-size:14px;font-weight:600;text-decoration:none;letter-spacing:.3px;'>Go to Login</a>";
        } else {
          sTitle    = "Access Denied";
          sSubtitle = "You're not authorized to use this app";
          sHint     = "Contact your administrator to get access";
          sFooter   = "";
        }

        var oHTML = new HTML({
          content:
            "<div class='unauth-body'>" +
            "<div class='unauth-icon-wrap'><div class='unauth-icon'>&#128274;</div></div>" +
            "<div class='unauth-title'>" + sTitle + "</div>" +
            "<div class='unauth-subtitle'>" + sSubtitle + "</div>" +
            "<div class='unauth-hint'>" + sHint + "</div>" +
            "<div class='unauth-divider'></div>" +
            sFooter +
            "</div>",
        });

        var oDialog = new Dialog({
          contentWidth: "360px",
          showHeader: false,
          resizable: false,
          draggable: false,
          escapeHandler: function (oPromise) {
            oPromise.reject();
          },
          content: [oHTML],
          afterOpen: function () {
            oDialog.$().addClass("unauthDialog");
          },
        });

        oDialog.open();
        return false;
      },

      // ── Periodic session validity check ─────────────────────────────
      _startSessionCheck: function () {
        var that = this;

        function getCookie(name) {
          var value = "; " + document.cookie;
          var parts = value.split("; " + name + "=");
          if (parts.length === 2) {
            return decodeURIComponent(parts.pop().split(";").shift());
          }
          return "";
        }

        // Snapshot the current user at session start
        var sInitEmployeeId = getCookie("employeeId");
        var sInitSessionId = getCookie("sessionId");

        this._oSessionCheckTimer = setInterval(function () {
          if (that._bSessionDialogOpen) return;

          var sEmployeeId = getCookie("employeeId");
          var sSessionId = getCookie("sessionId");

          var bExpired = !sEmployeeId || !sSessionId;
          var bUserChanged = !bExpired && sEmployeeId !== sInitEmployeeId;
          var bSessionChanged =
            !bExpired && !bUserChanged && sSessionId !== sInitSessionId;
          var bMismatch = bUserChanged || bSessionChanged;

          if (bExpired || bMismatch) {
            that._bSessionDialogOpen = true;
            clearInterval(that._oSessionCheckTimer);

            if (bSessionChanged) {
              MessageBox.warning("New session detected. Refresh to continue.", {
                title: "Session Updated",
                actions: ["Refresh"],
                onClose: function () {
                  that._bSessionDialogOpen = false;
                  window.location.reload();
                },
              });
            } else {
              var sMsg = bUserChanged
                ? "Another user has logged in. Please log in again."
                : "Your session has expired. Please log in again.";

              MessageBox.warning(sMsg, {
                title: "Session Expired",
                actions: [MessageBox.Action.OK],
                onClose: function () {
                  that._bSessionDialogOpen = false;
                  window.location.href = Login_Url;
                },
              });
            }
          }
        }, 20000);
      },

      // ── Logout ──────────────────────────────────────────────────────
      // =========================================================
      // Employee Info Popup (same card as LoginApp launchpad)
      // =========================================================
      onEmpIdPress: function (oEvent) {
        var that = this;
        var oBtn = oEvent.getSource();
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"] || "";
        var sSesId = oCookies["sessionId"] || "";

        if (!sEmpId) {
          sap.m.MessageBox.error("Employee ID not found in session.");
          return;
        }

        // Toggle: pressing again closes an open popup
        if (this._oEmpPopover && this._oEmpPopover.isOpen()) {
          this._oEmpPopover.close();
          return;
        }

        var esc = function (v) {
          return String(v === undefined || v === null || v === "" ? "-" : v)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
        };

        this.getView().setBusy(true);

        $.ajax({
          url:
            Base_url +
            "/api/employeeinfo/" +
            encodeURIComponent(sEmpId) +
            "/" +
            encodeURIComponent(sSesId),
          method: "GET",
          contentType: "application/json",
          headers: ngrokHeaders,

          success: function (oData) {
            that.getView().setBusy(false);
            var d = oData || {};

            // Inject popup CSS once
            if (!document.getElementById("empInfoCSS")) {
              var oStyle = document.createElement("style");
              oStyle.id = "empInfoCSS";
              oStyle.textContent = [
                ".empInfoDialog{border-radius:12px!important;box-shadow:0 8px 24px rgba(0,0,0,.12)!important;border:1px solid #e4e6ea!important;}",
                ".empInfoDialog .sapMPopoverCont{border-radius:12px!important;overflow:hidden!important;}",
                ".empInfoDialog .sapMPopoverScroll{padding:0!important}",
                ".empInfo-body{font-family:'72','72full',Arial,sans-serif;background:#ffffff;}",
                ".empInfo-header{background:#ffffff;padding:14px 16px;display:flex;align-items:center;gap:12px;border-bottom:1px solid #f0f0f0;}",
                ".empInfo-avatar{width:40px;height:40px;border-radius:50%;background:#f2f4f5;display:flex;align-items:center;justify-content:center;font-size:18px;color:#555;flex-shrink:0;}",
                ".empInfo-name{color:#1a1a1a;font-size:0.95rem;font-weight:700;margin-bottom:1px;}",
                ".empInfo-id{color:#888;font-size:0.75rem;}",
                ".empInfo-rows{padding:8px 16px 12px;}",
                ".empInfo-row{display:flex;justify-content:space-between;align-items:flex-start;padding:7px 0;border-bottom:1px solid #f2f4f5;}",
                ".empInfo-row:last-child{border-bottom:none;}",
                ".empInfo-label{font-size:0.7rem;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#aaa;min-width:110px;}",
                ".empInfo-value{font-size:0.8rem;color:#333;font-weight:500;text-align:right;word-break:break-word;max-width:160px;}",
              ].join("");
              document.head.appendChild(oStyle);
            }

            var oHTML = new sap.ui.core.HTML({
              content:
                "<div class='empInfo-body'>" +
                "<div class='empInfo-header'>" +
                "<div class='empInfo-avatar'>&#128100;</div>" +
                "<div>" +
                "<div class='empInfo-name'>" + esc(d.employeeName) + "</div>" +
                "<div class='empInfo-id'>" + esc(d.employeeId || sEmpId) + "</div>" +
                "</div>" +
                "</div>" +
                "<div class='empInfo-rows'>" +
                "<div class='empInfo-row'><span class='empInfo-label'>Email</span><span class='empInfo-value'>" + esc(d.email) + "</span></div>" +
                "<div class='empInfo-row'><span class='empInfo-label'>Employee Type</span><span class='empInfo-value'>" + esc(d.employeeType) + "</span></div>" +
                "<div class='empInfo-row'><span class='empInfo-label'>Production Role</span><span class='empInfo-value'>" + esc(d.productionRole) + "</span></div>" +
                "<div class='empInfo-row'><span class='empInfo-label'>Designation</span><span class='empInfo-value'>" + esc(d.officialDesignation) + "</span></div>" +
                "</div>" +
                "</div>",
            });

            var oPopover = new sap.m.Popover({
              contentWidth: "320px",
              showHeader: false,
              showArrow: true,
              placement: "Bottom",
              content: [oHTML],
              afterOpen: function () {
                oPopover.$().addClass("empInfoDialog");
              },
              afterClose: function () {
                oPopover.destroy();
                if (that._oEmpPopover === oPopover) {
                  that._oEmpPopover = null;
                }
              },
            });
            that._oEmpPopover = oPopover;
            that.getView().addDependent(oPopover);
            oPopover.openBy(oBtn);
          },

          error: function (oError) {
            that.getView().setBusy(false);
            var sMsg = "Failed to fetch employee info";
            try {
              var oResp = JSON.parse(oError.responseText);
              sMsg = oResp.message || sMsg;
            } catch (e) {}
            sapShowError(oError, sMsg);
          },
        });
      },

      onLogout: function () {
        MessageBox.confirm("Are you sure you want to logout?", {
          title: "Confirm Logout",
          icon: MessageBox.Icon.WARNING,
          actions: [MessageBox.Action.YES, MessageBox.Action.NO],
          emphasizedAction: MessageBox.Action.YES,
          onClose: function (sAction) {
            if (sAction === MessageBox.Action.YES) {
              if (this._oSessionCheckTimer) {
                clearInterval(this._oSessionCheckTimer);
              }
              ["employeeId", "sessionId", "plant", "appIds"].forEach(function (sKey) {
                document.cookie =
                  sKey + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
              });
              window.location.href = Login_Url;
            }
          }.bind(this),
        });
      },

      // ── Unapplied-filter warning ────────────────────────────────────
      _markFiltersDirty: function () {
        this.getView().getModel("viewModel").setProperty("/filtersDirty", true);
      },

      onOrderIdChange: function (oEvent) {
        // Order details are only fetched on Apply — typing/editing the
        // Order ID just auto-populates the Operation dropdown so the user
        // can pick one, then click Apply to load everything else.
        this._markFiltersDirty();

        // Manual edit invalidates any Job Card No captured from a
        // previous scan — go back to the concatenated fallback.
        this._sScannedJobCardId = null;

        var sOrderId = (
          oEvent.getParameter("value") ||
          this.getView().getModel("viewModel").getProperty("/filterOrder") ||
          ""
        ).trim();
        if (sOrderId) {
          this._loadOperationsOnly(sOrderId);
        }
      },

      // ── F4 value helps (Order ID / Date), data from GET /api/f4/... ──────
      onOrderValueHelp: function () {
        this._openF4ValueHelp({
          kind: "order",
          title: "Select Order",
          appId: "order_confirm",
          helpId: "orders_with_jobcards",
        });
      },

      onDateValueHelp: function () {
        this._openF4ValueHelp({
          kind: "date",
          title: "Select Shift Date",
          appId: "order_confirm",
          helpId: "shift_dates_jobcards",
        });
      },

      // Fetches the F4 list for the given app/help id and opens the shared
      // value-help dialog on it.
      _openF4ValueHelp: function (oConfig) {
        var that = this;
        var o = this._getSessionParams();
        this._oF4Config = oConfig;
        sapValueHelp({
          view: this.getView(),
          title: oConfig.title,
          request: sapF4Request(
            Base_url +
              "/api/f4/" +
              encodeURIComponent(oConfig.appId) +
              "/" +
              encodeURIComponent(oConfig.helpId) +
              "?" +
              $.param({
                empid: o.employeeId,
                sesid: o.sessionId,
                plant: o.plant,
              }),
          ),
          map: function (r) {
            var oRow = that._mapF4Rows([r], oConfig.kind)[0];
            return { key: oRow.key, title: oRow.title, desc: oRow.description };
          },
          onSelect: function (oItem) {
            that._applyF4(oItem);
          },
        });
      },

      // Maps F4 rows ({ key, key2, text, info }) to { key, title, description }.
      //  order: title = order no, description = material text | order type
      //  date:  key = "yyyy-MM-dd" (from "yyyyMMdd"), title = the API text
      _mapF4Rows: function (aValues, sKind) {
        return aValues.map(
          function (oRow) {
            if (sKind === "date") {
              var sIso = this._normalizeF4Date(oRow.key);
              return {
                key: sIso,
                title: oRow.text || this.formatDisplayDate(sIso),
                description: oRow.info || "",
              };
            }
            return {
              key: String(oRow.key || "").trim(),
              title: String(oRow.key || "").trim(),
              description: [oRow.text, oRow.info].filter(Boolean).join("  |  "),
            };
          }.bind(this),
        );
      },

      // Accepts "/Date(ms)/", "yyyy-MM-dd…", "dd.MM.yyyy" or "yyyyMMdd" and
      // returns "yyyy-MM-dd" ("" when unrecognised).
      _normalizeF4Date: function (v) {
        if (v === null || v === undefined) {
          return "";
        }
        var s = String(v).trim();
        var m = s.match(/\/Date\((-?\d+)\)\//);
        if (m) {
          return new Date(parseInt(m[1], 10)).toISOString().split("T")[0];
        }
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
          return s.substring(0, 10);
        }
        m = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
        if (m) {
          return m[3] + "-" + m[2] + "-" + m[1];
        }
        if (/^\d{8}$/.test(s)) {
          return (
            s.substring(0, 4) +
            "-" +
            s.substring(4, 6) +
            "-" +
            s.substring(6, 8)
          );
        }
        return "";
      },



      _applyF4: function (oData) {
        var oViewModel = this.getView().getModel("viewModel");

        if (this._oF4Config.kind === "order") {
          oViewModel.setProperty("/filterOrder", oData.key);
          // A picked order invalidates any previously scanned job card no.
          this._sScannedJobCardId = null;
          this._markFiltersDirty();
          this._loadOperationsOnly(oData.key);
        } else if (oData.key) {
          oViewModel.setProperty("/filterDate", oData.key);
          this._markFiltersDirty();
        } else {
          sap.m.MessageToast.show("The selected row has no valid date.");
        }
      },

      // Fetches order details purely to populate the Operation dropdown
      // (used on Order ID entry / scan) — does NOT touch productionOrderModel
      // or /orderLoaded, so the Order Details panel stays hidden until the
      // user actually clicks Apply.
      _loadOperationsOnly: function (sOrderId) {
        var oView = this.getView();
        var oViewModel = oView.getModel("viewModel");

        oViewModel.setProperty("/operationEnabled", false);
        oView.setModel(new JSONModel({ results: [] }), "operationListModel");

        var o = this._getSessionParams();
        var sUrl =
          Base_url +
          "/api/productionconfirmation/orderdetails/" +
          sOrderId +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Order details (operations preview):", oResponse);
            var aResults = (oResponse && oResponse.results) || [];
            var oOrder = aResults[0];
            var aOperations = [];
            if (oOrder) {
              aOperations =
                (oOrder.npToOperation && oOrder.npToOperation.results) || [];
              aOperations = aOperations.map(function (oOp) {
                var oItem = Object.assign({}, oOp);
                delete oItem.__metadata;
                delete oItem.npToComponent;
                delete oItem.npToJobCardItem;
                delete oItem.npToConsumption;
                return oItem;
              });
            }

            oView.setModel(
              new JSONModel({ results: aOperations }),
              "operationListModel",
            );
            oViewModel.setProperty("/operationEnabled", aOperations.length > 0);

            if (aOperations.length > 0) {
              sap.m.MessageToast.show("Select an operation and click Apply.");
            }
          },
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Order details (operations preview).");
            console.log("Order details (operations preview) error:",
              oXHR,
              sStatus,
              sError,
            );
          },
        });
      },

      // Display formatter: "yyyy-MM-dd" -> "dd.MM.yyyy".
      formatDisplayDate: function (sIso) {
        var m = (sIso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? m[3] + "." + m[2] + "." + m[1] : "";
      },

      // The date input is one-way bound for display; typed text is parsed
      // here and written back to /filterDate, or reverted if invalid.
      onDateTextChange: function (oEvent) {
        var oInput = oEvent.getSource();
        var oModel = this.getView().getModel("viewModel");
        var sIso = this._normalizeF4Date(oEvent.getParameter("value"));

        if (!sIso || isNaN(Date.parse(sIso))) {
          sap.m.MessageToast.show("Please enter a valid date (DD.MM.YYYY).");
          oInput.setValue(
            this.formatDisplayDate(oModel.getProperty("/filterDate")),
          );
          return;
        }
        oModel.setProperty("/filterDate", sIso);
        oInput.setValue(this.formatDisplayDate(sIso));
        this._markFiltersDirty();
      },

      onShiftChange: function () {
        this._markFiltersDirty();
      },

      // ── Operation Change ─────────────────────────────────────────────
      onOperationChange: function (oEvent) {
        var oItem = oEvent.getParameter("selectedItem");
        var sOperation = oItem ? oItem.getKey() : "";
        this.getView()
          .getModel("viewModel")
          .setProperty("/filterOperation", sOperation);
        console.log("Selected operation:", sOperation);
      },

      // Mould orders: Actual Cycle Time must fall within the order's
      // Min/Max Cycle Time; an out-of-range value is rejected and cleared.
      onActualCycleTimeChange: function (oEvent) {
        var oInput = oEvent.getSource();
        if (!this._validateMaskedTime(oInput)) {
          return;
        }
        var bMould =
          this.getView().getModel("productionOrderModel").getProperty("/IsMouldOrder") === "X";
        var sError = bMould ? this._checkCycleTimeRange(oInput.getValue()) : "";
        if (sError) {
          MessageBox.error(sError, { title: "Invalid Actual Cycle Time" });
          this._clearMaskedTime(oInput);
        }
      },

      // ── Operator Value Help (select an operator to add to the
      //    confirmation table) ─────────────────────────────────────────
      onOpenOperatorValueHelp: function () {
        // Mould orders need the mould inputs before any operator is added,
        // since the operator's yield is derived from them.
        var oView = this.getView();
        if (
          oView.getModel("productionOrderModel").getProperty("/IsMouldOrder") ===
          "X"
        ) {
          var oHeader = oView.getModel("confirmationHeaderModel").getData();
          var aMissing = [];
          if (!(parseFloat(oHeader.actualCavityNo) > 0)) {
            aMissing.push("Actual Cavity No");
          }
          if (!oHeader.actualCycleTime) {
            aMissing.push("Actual Cycle Time");
          }
          if (!(parseFloat(oHeader.numberOfShots) > 0)) {
            aMissing.push("Number of Shots");
          }
          if (aMissing.length) {
            MessageBox.warning(
              "Please enter " +
                aMissing.join(", ") +
                " before adding an operator.",
              { title: "Details Required" },
            );
            return;
          }
        }

        if (!this._oOperatorValueHelpDialog) {
          this._oOperatorValueHelpDialog = sap.ui.xmlfragment(
            "productionconfirmation.view.OperatorValueHelp",
            this,
          );
          this.getView().addDependent(this._oOperatorValueHelpDialog);
        }
        this._oOperatorValueHelpDialog.open();
      },

      // Filters the value help list by employee ID or name (name field is
      // used only if the backend happens to provide one).
      onSearchValueHelpOperator: function (oEvent) {
        var sValue =
          oEvent.getParameter("value") || oEvent.getParameter("newValue") || "";
        var oBinding = oEvent.getSource().getBinding("items");
        if (!sValue) {
          oBinding.filter([]);
          return;
        }
        var oFilter = new sap.ui.model.Filter({
          filters: [
            new sap.ui.model.Filter(
              "employeeId",
              sap.ui.model.FilterOperator.Contains,
              sValue,
            ),
            new sap.ui.model.Filter(
              "employeeName",
              sap.ui.model.FilterOperator.Contains,
              sValue,
            ),
          ],
          and: false,
        });
        oBinding.filter([oFilter]);
      },

      onOperatorValueHelpConfirm: function (oEvent) {
        var oSelectedItem = oEvent.getParameter("selectedItem");
        if (!oSelectedItem) {
          return;
        }

        var oOperator = oSelectedItem
          .getBindingContext("operatorAssignmentModel")
          .getObject();

        var oModel = this.getView().getModel("confirmationTableModel");
        var aRows = oModel.getProperty("/results") || [];

        var bDuplicate = aRows.some(function (oRow) {
          return oRow.employeeId === oOperator.employeeId;
        });
        if (bDuplicate) {
          sap.m.MessageToast.show(
            oOperator.employeeId + " is already added to the table.",
          );
          return;
        }

        var sYield = this._calcMouldYield(oOperator, aRows);

        // Adding a yield changes the total, which makes a saved goods
        // movement draft stale — confirm before discarding it (Cancel
        // leaves the operator out).
        if (this._bBatchDraftSaved && sYield) {
          MessageBox.confirm(
            "A batch split already exists as a saved draft. Adding this " +
              "operator changes the yield and will clear the existing batch " +
              "split data. Continue?",
            {
              title: "Yield Changed",
              actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
              emphasizedAction: MessageBox.Action.OK,
              onClose: function (sAction) {
                if (sAction === MessageBox.Action.OK) {
                  this._clearBatchDraft();
                  this._pushOperatorRow(oOperator, sYield);
                }
              }.bind(this),
            },
          );
          return;
        }

        this._pushOperatorRow(oOperator, sYield);
      },

      _pushOperatorRow: function (oOperator, sYield) {
        var oModel = this.getView().getModel("confirmationTableModel");
        var aRows = oModel.getProperty("/results") || [];
        aRows.push(
          Object.assign({}, oOperator, {
            yieldQty: sYield,
            reworkQty: "0",
            scrapQty: "0",
            lastValidYieldQty: sYield,
          }),
        );
        oModel.setProperty("/results", aRows);
        this._recalcConfirmationTotals();

        // The picked operator now lives in the table row — clear the
        // field so it's ready for the next selection.
        this.getView()
          .getModel("viewModel")
          .setProperty("/selectedOperatorLabel", "");
      },

      // Mould orders: the yield pre-filled for a newly added operator is
      // Actual Cavity No × Number of Shots, limited to what is still
      // unallocated across the operators already in the table, and to this
      // operator's remaining target (Target − Confirmed) so the row stays
      // valid under the yield-change rules. "" when nothing is left.
      _calcMouldYield: function (oOperator, aRows) {
        var oView = this.getView();
        if (
          oView.getModel("productionOrderModel").getProperty("/IsMouldOrder") !==
          "X"
        ) {
          return "";
        }
        var oHeader = oView.getModel("confirmationHeaderModel").getData();
        var fMaxYield =
          (parseFloat(oHeader.actualCavityNo) || 0) *
          (parseFloat(oHeader.numberOfShots) || 0);
        var fAllocated = aRows.reduce(function (fSum, o) {
          return fSum + (parseFloat(o.yieldQty) || 0);
        }, 0);
        var fRemainingTarget =
          (parseFloat(oOperator.targetQty) || 0) -
          (parseFloat(oOperator.confirmedQty) || 0);

        var fYield = Math.min(fMaxYield - fAllocated, fRemainingTarget);
        return fYield > 0 ? String(parseFloat(fYield.toFixed(3))) : "";
      },

      // Drops the saved goods-movement draft and everything cached for it.
      _clearBatchDraft: function () {
        var oView = this.getView();
        this._oMaterialBatches = {};
        this._oConsumptionContext = null;
        this._bBatchDraftSaved = false;
        this._aDraftSelectedKeys = null;
        this._fLastActivityYield = null;
        oView.setModel(new JSONModel({ results: [] }), "consumptionModel");
        oView.setModel(new JSONModel({ results: [] }), "batchModel");
        oView.setModel(
          new JSONModel({
            itemNo: "",
            material: "",
            materialDesc: "",
            quantity: 0,
            unit: "",
            totalSplitQty: 0,
          }),
          "batchContextModel",
        );
      },

      onRemoveConfirmationOperator: function (oEvent) {
        var oContext = oEvent
          .getSource()
          .getBindingContext("confirmationTableModel");
        if (!oContext) return;

        var sPath = oContext.getPath();
        var iIndex = parseInt(sPath.split("/").pop(), 10);

        var oModel = this.getView().getModel("confirmationTableModel");
        var aRows = oModel.getProperty("/results") || [];
        aRows.splice(iIndex, 1);
        oModel.setProperty("/results", aRows);
        this._recalcConfirmationTotals();
      },

      // Fires on change of Rework/Scrap Qty inputs in the table.
      onConfirmationQtyChange: function () {
        this._recalcConfirmationTotals();
      },

      // Fires on change of an operator's Yield Qty. If a batch split was
      // already saved as draft for the previous total yield, warn that it
      // is now stale — confirm before clearing it (Cancel reverts the
      // yield edit instead).
      onOperatorYieldChange: function (oEvent) {
        var oContext = oEvent
          .getSource()
          .getBindingContext("confirmationTableModel");
        var sPath = oContext.getPath();
        var oRow = oContext.getObject();
        var oModel = this.getView().getModel("confirmationTableModel");

        var fYieldQty = parseFloat(oRow.yieldQty) || 0;
        var fTargetQty = parseFloat(oRow.targetQty) || 0;
        var fConfirmedQty = parseFloat(oRow.confirmedQty) || 0;
        var fRemainingQty = fTargetQty - fConfirmedQty;

        // For mould orders, check total yield vs. Actual Cavity No ×
        // Number of Shots FIRST, then fall through to the per-operator
        // remaining Target Qty (Target − Confirmed) check below.
        var oView = this.getView();
        var bIsMouldOrder =
          oView
            .getModel("productionOrderModel")
            .getProperty("/IsMouldOrder") === "X";
        if (bIsMouldOrder) {
          var oHeaderModel = oView.getModel("confirmationHeaderModel");
          var sActualCavityNo = oHeaderModel.getProperty("/actualCavityNo");
          var sNumberOfShots = oHeaderModel.getProperty("/numberOfShots");
          var sActualCycleTime = oHeaderModel.getProperty("/actualCycleTime");

          if (!sActualCavityNo || !sNumberOfShots || !sActualCycleTime) {
            MessageBox.warning(
              "Please enter Actual Cavity No, Number of Shots, and " +
                "Actual Cycle Time before entering Yield Qty.",
              { title: "Details Required" },
            );
            oModel.setProperty(sPath + "/yieldQty", oRow.lastValidYieldQty);
            this._recalcConfirmationTotals();
            return;
          }

          var fActualCavityNo = parseFloat(sActualCavityNo) || 0;
          var fNumberOfShots = parseFloat(sNumberOfShots) || 0;
          var fMaxYield = fActualCavityNo * fNumberOfShots;

          var aAllRows = oModel.getProperty("/results") || [];
          var fTotalYield = aAllRows.reduce(function (fSum, o) {
            return fSum + (parseFloat(o.yieldQty) || 0);
          }, 0);

          if (fTotalYield > fMaxYield) {
            MessageBox.error(
              "Total Yield Qty (" +
                fTotalYield +
                ") exceeds Actual Cavity No × Number of Shots (" +
                fActualCavityNo +
                " × " +
                fNumberOfShots +
                " = " +
                fMaxYield +
                ").",
            );
            oModel.setProperty(sPath + "/yieldQty", "");
            this._recalcConfirmationTotals();
            return;
          }
        }

        if (fYieldQty > fRemainingQty) {
          MessageBox.error(
            "Yield Qty (" +
              fYieldQty +
              ") cannot exceed this operator's remaining Target Qty (" +
              fRemainingQty +
              " = Target " +
              fTargetQty +
              " − Confirmed " +
              fConfirmedQty +
              ").",
          );
          oModel.setProperty(sPath + "/yieldQty", oRow.lastValidYieldQty);
          this._recalcConfirmationTotals();
          return;
        }

        this._recalcConfirmationTotals();

        if (!this._bBatchDraftSaved) {
          oModel.setProperty(sPath + "/lastValidYieldQty", oRow.yieldQty);
          return;
        }

        MessageBox.confirm(
          "A batch split already exists as a saved draft. Changing the " +
            "yield will clear the existing batch split data. Continue?",
          {
            title: "Yield Changed",
            actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
            emphasizedAction: MessageBox.Action.OK,
            onClose: function (sAction) {
              if (sAction !== MessageBox.Action.OK) {
                // Cancelled — revert the yield edit and its effect on
                // the totals.
                oModel.setProperty(sPath + "/yieldQty", oRow.lastValidYieldQty);
                this._recalcConfirmationTotals();
                return;
              }

              oModel.setProperty(sPath + "/lastValidYieldQty", oRow.yieldQty);
              this._clearBatchDraft();
            }.bind(this),
          },
        );
      },

      // ── Sum Yield/Rework/Scrap Qty across all rows in the confirmation
      //    table and publish under viewModel>/confirmationTotals, which
      //    the table's column footers are bound to. ────────────────────
      _recalcConfirmationTotals: function () {
        var aRows =
          this.getView()
            .getModel("confirmationTableModel")
            .getProperty("/results") || [];

        var oTotals = aRows.reduce(
          function (oAcc, oRow) {
            oAcc.yieldQty += parseFloat(oRow.yieldQty) || 0;
            oAcc.reworkQty += parseFloat(oRow.reworkQty) || 0;
            oAcc.scrapQty += parseFloat(oRow.scrapQty) || 0;
            return oAcc;
          },
          { yieldQty: 0, reworkQty: 0, scrapQty: 0 },
        );

        this.getView()
          .getModel("viewModel")
          .setProperty("/confirmationTotals", oTotals);

        // Only re-fetch activity details when the total yield actually
        // changed (rework/scrap edits also land here but shouldn't
        // trigger a redundant call).
        if (oTotals.yieldQty !== this._fLastActivityYield) {
          this._fLastActivityYield = oTotals.yieldQty;
          this._fetchActivityDetails(oTotals.yieldQty);
        }
      },

      // ── Activity Details (fetched whenever total yield changes) ──────────
      _fetchActivityDetails: function (fYield) {
        var oView = this.getView();
        var sOrder = oView
          .getModel("operationDetailModel")
          .getProperty("/order");
        var sOperation = oView
          .getModel("viewModel")
          .getProperty("/filterOperation");
        if (!sOrder || !sOperation) {
          return;
        }

        var o = this._getSessionParams();
        var sUrl =
          Base_url +
          "/api/productionconfirmation/activitydetails/" +
          sOrder +
          "/" +
          sOperation +
          "/" +
          fYield +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Activity details:", oResponse);

            var oActivityData =
              (oResponse.results && oResponse.results[0]) || {};
            var oOperationDetailModel = oView.getModel("operationDetailModel");
            var oOperationData = oOperationDetailModel.getData();
            var aActivities = this._buildActivityList(
              oOperationData,
              oActivityData,
            );
            oOperationDetailModel.setProperty("/activities", aActivities);

            // Also refresh the raw ConfActivity{n}/ConfActiUnit{n} fields
            // on the model itself, so onSubmitOrderConfirmation can read
            // the latest confirmed activity values straight off it.
            for (var i = 1; i <= 6; i++) {
              oOperationDetailModel.setProperty(
                "/ConfActivity" + i,
                oActivityData["ConfActivity" + i] || "0",
              );
              oOperationDetailModel.setProperty(
                "/ConfActiUnit" + i,
                oActivityData["ConfActiUnit" + i] || "",
              );
            }
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Activity details.");
            console.log("Activity details error:", oXHR, sStatus, sError);
          },
        });
      },

      // ── Add Consumption ────────────────────────────────────────────────
      onAddConsumption: function () {
        var oView = this.getView();

        // A batch split was already saved as draft for the current yield —
        // just show that saved data again instead of re-fetching.
        if (this._bBatchDraftSaved) {
          this._openConsumptionDialog();
          return;
        }

        var aOperatorRows =
          oView.getModel("confirmationTableModel").getProperty("/results") ||
          [];
        var oMissingYieldRow = aOperatorRows.find(function (oRow) {
          return (
            oRow.yieldQty === "" ||
            oRow.yieldQty === null ||
            oRow.yieldQty === undefined
          );
        });
        if (oMissingYieldRow) {
          MessageBox.warning(
            "Please provide Yield Qty for operator " +
              oMissingYieldRow.employeeId +
              ".",
            { title: "Yield Required" },
          );
          return;
        }

        var fTotalYield =
          oView
            .getModel("viewModel")
            .getProperty("/confirmationTotals/yieldQty") || 0;

        if (fTotalYield <= 0) {
          MessageBox.error("Total Yield Qty is 0. Please add yield first.");
          return;
        }

        var sOrder = oView
          .getModel("operationDetailModel")
          .getProperty("/order");
        var sOperation = oView
          .getModel("viewModel")
          .getProperty("/filterOperation");
        var o = this._getSessionParams();

        // Remembered for the "Get Batch Info" call, which needs the same
        // order/operation/yield/session context as this call.
        this._oConsumptionContext = {
          order: sOrder,
          operation: sOperation,
          yield: fTotalYield,
        };

        var sUrl =
          Base_url +
          "/api/productionconfirmation/consumptiondetails/" +
          sOrder +
          "/" +
          sOperation +
          "/" +
          fTotalYield +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        oView.setBusy(true);
        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Consumption details:", oResponse);
            var aResults = (oResponse && oResponse.results) || [];
            // Track each row's last-committed Quantity so a cancelled
            // edit can be reverted cleanly.
            aResults = aResults.map(function (oMatRow) {
              return Object.assign({}, oMatRow, {
                originalQuantity: oMatRow.Quantity,
                baseQuantity: oMatRow.Quantity, // required qty from the API
              });
            });
            this._bSelectAllPending = true;
            oView.setModel(
              new JSONModel({ results: aResults }),
              "consumptionModel",
            );
            oView.setModel(new JSONModel({ results: [] }), "batchModel");
            oView.setModel(
              new JSONModel({
                itemNo: "",
                material: "",
                materialDesc: "",
                quantity: 0,
                unit: "",
                totalSplitQty: 0,
              }),
              "batchContextModel",
            );
            // Fresh consumption fetch — start tracking batch splits for
            // this order/operation from scratch.
            this._oMaterialBatches = {};
            this._openConsumptionDialog();

            // Auto-fetch batch details for every material up front, so
            // "Get Batch" just displays already-loaded (and possibly
            // edited) data instead of hitting the API on every click.
            if (aResults.length > 0) {
              oView.setBusy(true);
              this._prefetchAllMaterialBatches(aResults, function () {
                oView.setBusy(false);
              });
            }
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            console.log("Consumption details error:", oXHR, sStatus, sError);
            sapShowError(oXHR, "Failed to fetch consumption details.");
          },
          complete: function () {
            oView.setBusy(false);
          },
        });
      },

      // ── Consumption Quantity Change ───────────────────────────────────
      // Editing a material's Quantity invalidates its previously fetched
      // batch split, so confirm with the user, then either re-fetch that
      // material's batches (OK) or revert the Quantity edit (Cancel).
      onConsumptionQtyChange: function (oEvent) {
        var oContext = oEvent.getSource().getBindingContext("consumptionModel");
        var sPath = oContext.getPath();
        var oRow = oContext.getObject();
        var oCtx = this._oConsumptionContext;
        if (!oRow || !oCtx) {
          return;
        }

        var oConsumptionModel = this.getView().getModel("consumptionModel");

        // Goods Movement quantity rule (CONF_PROP)
        var fNew = Number(String(oRow.Quantity).replace(/m$/i, ""));
        var sRuleError = "";
        if (isNaN(fNew) || fNew < 0) {
          sRuleError = "Quantity must be a number of 0 or more.";
        } else if (this._oGoodsMovementRule && !this._oGoodsMovementRule.noLimit) {
          var fBase = parseFloat(oRow.baseQuantity) || 0;
          var fMax =
            Math.round(fBase * (1 + this._oGoodsMovementRule.tolPct / 100) * 1000) / 1000;
          if (fNew > fMax) {
            sRuleError =
              "Quantity for " + oRow.material + " cannot exceed " + fMax + " " + (oRow.unit || "") +
              " (required " + fBase +
              (this._oGoodsMovementRule.tolPct > 0
                ? " + " + this._oGoodsMovementRule.tolPct + "% tolerance"
                : "") +
              ").";
          }
        }
        if (sRuleError) {
          oConsumptionModel.setProperty(sPath + "/Quantity", oRow.originalQuantity);
          MessageBox.error(sRuleError, { title: "Quantity Not Allowed" });
          return;
        }

        MessageBox.confirm(
          "Quantity changed for " +
            oRow.material +
            ". Fetching the latest batch data will overwrite any manual " +
            "Split Qty entries you've made for this material. Continue?",
          {
            title: "Quantity Changed",
            actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
            emphasizedAction: MessageBox.Action.OK,
            onClose: function (sAction) {
              if (sAction !== MessageBox.Action.OK) {
                // Cancelled — revert the Quantity back to its last
                // committed value.
                oConsumptionModel.setProperty(
                  sPath + "/Quantity",
                  oRow.originalQuantity,
                );
                return;
              }

              var oView = this.getView();
              oView.setBusy(true);
              this._fetchMaterialBatch(
                oCtx,
                oRow,
                function () {
                  oView.setBusy(false);

                  // The new Quantity is now the committed baseline.
                  oConsumptionModel.setProperty(
                    sPath + "/originalQuantity",
                    oRow.Quantity,
                  );

                  // Show the freshly fetched batch data for this row, as
                  // if "Get Batch" had just been clicked on it.
                  this._displayMaterialBatch(oRow);
                }.bind(this),
              );
            }.bind(this),
          },
        );
      },

      // ── Get Batch (per-row button in the consumption table) ──────────────
      onGetBatchInfo: function (oEvent) {
        var oRow = oEvent
          .getSource()
          .getBindingContext("consumptionModel")
          .getObject();
        var oCtx = this._oConsumptionContext;
        if (!oRow || !oCtx) {
          sap.m.MessageToast.show(
            "Unable to determine order/operation context.",
          );
          return;
        }

        // Batches for every material are pre-fetched when the consumption
        // dialog opens (see _prefetchAllMaterialBatches) — this just
        // displays whatever is already cached (edits included).
        if (this._oMaterialBatches && this._oMaterialBatches[oRow.material]) {
          this._displayMaterialBatch(oRow);
          return;
        }

        // Safety fallback (e.g. the prefetch for this material failed
        // earlier) — fetch it on demand instead of showing nothing.
        this.getView().setBusy(true);
        this._fetchMaterialBatch(
          oCtx,
          oRow,
          function () {
            this.getView().setBusy(false);
            this._displayMaterialBatch(oRow);
          }.bind(this),
        );
      },

      // Publishes a material's context (for the message strip/quantity
      // check) and its cached batch rows into batchContextModel/batchModel
      // — the same effect as clicking "Get Batch" on that material's row.
      _displayMaterialBatch: function (oRow) {
        var oView = this.getView();
        oView.setModel(
          new JSONModel({
            itemNo: oRow.itemNo,
            material: oRow.material,
            materialDesc: oRow.materialDesc,
            quantity: parseFloat(oRow.Quantity) || 0,
            unit: oRow.unit,
            totalSplitQty: 0,
          }),
          "batchContextModel",
        );
        oView.setModel(
          new JSONModel({
            results:
              (this._oMaterialBatches &&
                this._oMaterialBatches[oRow.material]) ||
              [],
          }),
          "batchModel",
        );
        this._recalcBatchSplitTotal();
      },

      // Fetches & caches batch details for every material in the
      // consumption table; fnDone fires once all calls have settled.
      _prefetchAllMaterialBatches: function (aMaterialRows, fnDone) {
        if (!aMaterialRows.length) {
          fnDone();
          return;
        }
        var oCtx = this._oConsumptionContext;
        var iPending = aMaterialRows.length;
        aMaterialRows.forEach(
          function (oMatRow) {
            this._fetchMaterialBatch(oCtx, oMatRow, function () {
              iPending--;
              if (iPending === 0) {
                fnDone();
              }
            });
          }.bind(this),
        );
      },

      // Fetches componentbatchdetails for a single material, stores the
      // (cleaned) result in this._oMaterialBatches[material], and calls
      // fnCallback() once settled (success or error).
      _fetchMaterialBatch: function (oCtx, oMatRow, fnCallback) {
        var o = this._getSessionParams();
        var sUrl =
          Base_url +
          "/api/productionconfirmation/componentbatchdetails/" +
          oCtx.order +
          "/" +
          oCtx.operation +
          "/" +
          oMatRow.material +
          "/" +
          oMatRow.itemNo +
          "/" +
          this._formatQtyForUrl(oMatRow.Quantity) +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log(
              "Component batch details for " + oMatRow.material + ":",
              oResponse,
            );
            var aBatchResults = (oResponse && oResponse.results) || [];
            // Track each row's last-known-valid Split Qty so an over-limit
            // edit can be reverted cleanly.
            aBatchResults = aBatchResults.map(function (oBatchRow) {
              return Object.assign({}, oBatchRow, {
                lastValidSplitQty: parseFloat(oBatchRow.splitQty) || 0,
              });
            });
            if (!this._oMaterialBatches) {
              this._oMaterialBatches = {};
            }
            this._oMaterialBatches[oMatRow.material] = aBatchResults;
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            console.log(
              "Component batch details error for " + oMatRow.material + ":",
              oXHR,
              sStatus,
              sError,
            );
            sapShowError(
              oXHR,
              "Could not load batch details for " + oMatRow.material + ".",
            );
            if (!this._oMaterialBatches) {
              this._oMaterialBatches = {};
            }
            this._oMaterialBatches[oMatRow.material] = [];
          }.bind(this),
          complete: function () {
            fnCallback();
          },
        });
      },

      // Fires on change of any Split Qty input in the batch table. If the
      // edit pushes the total over the material's Quantity, revert that
      // row back to its last valid value and alert the user.
      onBatchSplitQtyChange: function (oEvent) {
        var oView = this.getView();
        var oBatchModel = oView.getModel("batchModel");
        var oContext = oEvent.getSource().getBindingContext("batchModel");
        var sPath = oContext.getPath();
        var oRow = oContext.getObject();

        var fQuantity =
          oView.getModel("batchContextModel").getProperty("/quantity") || 0;
        var aRows = oBatchModel.getProperty("/results") || [];
        var fTotal = aRows.reduce(function (fSum, o) {
          return fSum + (parseFloat(o.splitQty) || 0);
        }, 0);

        var fSplitQty = parseFloat(oRow.splitQty) || 0;
        var fAvailableQty = parseFloat(oRow.availableQty) || 0;

        if (fSplitQty > fAvailableQty) {
          MessageBox.error(
            "Split Qty (" +
              fSplitQty +
              ") exceeds the available quantity (" +
              fAvailableQty +
              ") for batch " +
              oRow.batch +
              ".",
          );
          oBatchModel.setProperty(sPath + "/splitQty", oRow.lastValidSplitQty);
        } else if (fTotal > fQuantity) {
          MessageBox.error(
            "Total Split Qty (" +
              fTotal +
              ") exceeds the selected material's Quantity (" +
              fQuantity +
              ").",
          );
          oBatchModel.setProperty(sPath + "/splitQty", oRow.lastValidSplitQty);
        } else {
          oBatchModel.setProperty(
            sPath + "/lastValidSplitQty",
            parseFloat(oRow.splitQty) || 0,
          );
        }

        // Keep the per-material snapshot used at submit time in sync.
        var sMaterial = oView
          .getModel("batchContextModel")
          .getProperty("/material");
        if (sMaterial && this._oMaterialBatches) {
          this._oMaterialBatches[sMaterial] =
            oBatchModel.getProperty("/results");
        }

        this._recalcBatchSplitTotal();
      },

      // Sums Split Qty across all batch rows and publishes it to
      // batchContextModel>/totalSplitQty (the message strip is bound to
      // this and turns Error when it exceeds the material's Quantity).
      _recalcBatchSplitTotal: function () {
        var oView = this.getView();
        var aRows = oView.getModel("batchModel").getProperty("/results") || [];
        var fTotal = aRows.reduce(function (fSum, oRow) {
          return fSum + (parseFloat(oRow.splitQty) || 0);
        }, 0);

        oView
          .getModel("batchContextModel")
          .setProperty("/totalSplitQty", fTotal);
      },

      // Builds the npToConsumption-shaped array: one entry per material
      // that has at least one nonzero Split Qty batch, each carrying only
      // its nonzero-split npToBatch rows. Shared by Submit and Save-as-Draft.
      // Material Details table: every row is selected by default each time
      // fresh consumption data is loaded; later re-renders (e.g. reopening
      // the dialog) keep whatever the user has selected.
      onConsumptionTableUpdateFinished: function (oEvent) {
        if (!this._bSelectAllPending) {
          return;
        }
        var oTable = oEvent.getSource();
        if (oTable.getItems().length) {
          oTable.selectAll();
          this._bSelectAllPending = false;
        }
      },

      // itemNo of every material currently ticked in the Material Details table.
      _getSelectedMaterialKeys: function () {
        var oTable = sap.ui.getCore().byId("consumptionTable");
        if (!oTable) {
          return [];
        }
        return oTable.getSelectedItems().map(function (oItem) {
          return oItem.getBindingContext("consumptionModel").getObject().itemNo;
        });
      },

      // aSelectedKeys (optional): only materials whose itemNo is listed are
      // included; omit it to consider every material.
      _buildConsumptionArray: function (
        sOrderPadded,
        sOperationId,
        aSelectedKeys,
      ) {
        var aConsumptionRows =
          this.getView().getModel("consumptionModel").getProperty("/results") ||
          [];
        var oMaterialBatches = this._oMaterialBatches || {};

        return aConsumptionRows
          .map(function (oMatRow) {
            if (aSelectedKeys && aSelectedKeys.indexOf(oMatRow.itemNo) === -1) {
              return null;
            }
            var aBatchRows = oMaterialBatches[oMatRow.material] || [];
            var aNonZeroBatches = aBatchRows
              .filter(function (oBatchRow) {
                return (parseFloat(oBatchRow.splitQty) || 0) !== 0;
              })
              .map(function (oBatchRow) {
                return {
                  order: sOrderPadded,
                  operation: sOperationId,
                  itemNo: oMatRow.itemNo,
                  material: oMatRow.material,
                  batch: oBatchRow.batch,
                  splitQty: oBatchRow.splitQty,
                };
              });

            // Movement type 531 is always included, batch split or not;
            // every other movement type (e.g. 261) only qualifies when it
            // has at least one nonzero-split batch.
            var bIs531 = oMatRow.movementType === "531";
            if (!bIs531 && aNonZeroBatches.length === 0) {
              return null;
            }

            return {
              order: sOrderPadded,
              operation: sOperationId,
              itemNo: oMatRow.itemNo,
              storageLoc: oMatRow.storageLoc,
              movementType: oMatRow.movementType,
              material: oMatRow.material,
              Quantity: oMatRow.Quantity,
              unit: oMatRow.unit,
              reservationNo: oMatRow.reservationNo || "",
              reservationItem: oMatRow.reservationItem || "",
              npToBatch: aNonZeroBatches,
            };
          })
          .filter(Boolean);
      },

      // ── Save as Draft ─────────────────────────────────────────────────
      // Saves the ticked materials' consumption + their nonzero batch splits
      // (same shape as the Submit payload's npToConsumption).
      onSaveConsumptionDraft: function () {
        var oCtx = this._oConsumptionContext;
        var sOrderPadded = ((oCtx && oCtx.order) || "")
          .toString()
          .padStart(12, "0");
        var sOperationId = oCtx && oCtx.operation;

        var aSelectedKeys = this._getSelectedMaterialKeys();
        if (aSelectedKeys.length === 0) {
          sap.m.MessageToast.show("Please select at least one material.");
          return;
        }

        var aDraft = this._buildConsumptionArray(
          sOrderPadded,
          sOperationId,
          aSelectedKeys,
        );

        console.log("Consumption draft:", aDraft);

        if (aDraft.length === 0) {
          sap.m.MessageToast.show(
            "No selected materials with non-zero Split Qty to save.",
          );
          return;
        }

        // Remember that a draft now exists for the current yield, so a
        // later "Add Consumption" click can just re-show this data instead
        // of re-fetching, unless the yield changes (see
        // onOperatorYieldChange, which clears this flag). The selection is
        // kept so Submit sends exactly what was saved.
        this._bBatchDraftSaved = true;
        this._aDraftSelectedKeys = aSelectedKeys;

        // TODO: point this at the real save-draft endpoint once available.
        sap.m.MessageToast.show("Consumption saved as draft.");
        this.onCloseConsumptionDialog();
      },

      _openConsumptionDialog: function () {
        if (!this._oConsumptionDialog) {
          this._oConsumptionDialog = sap.ui.xmlfragment(
            "productionconfirmation.view.ConsumptionDialog",
            this,
          );
          this.getView().addDependent(this._oConsumptionDialog);
        }
        this._oConsumptionDialog.open();
      },

      onCloseConsumptionDialog: function () {
        if (this._oConsumptionDialog) {
          this._oConsumptionDialog.close();
        }
      },

      // ── Submit Order Confirmation ──────────────────────────────────────
      onSubmitOrderConfirmation: function (oEvent, bCycleTimeAsked) {
        var oView = this.getView();
        var oHeader = oView.getModel("confirmationHeaderModel").getData();
        var aRows =
          oView.getModel("confirmationTableModel").getProperty("/results") ||
          [];

        var bIsMouldOrder =
          oView
            .getModel("productionOrderModel")
            .getProperty("/IsMouldOrder") === "X";
        if (bIsMouldOrder) {
          if (!oHeader.actualCavityNo) {
            sap.m.MessageToast.show("Please enter Actual Cavity No.");
            return;
          }
          if (!oHeader.actualCycleTime) {
            sap.m.MessageToast.show("Please enter Actual Cycle Time.");
            return;
          }
          if (!oHeader.numberOfShots) {
            sap.m.MessageToast.show("Please enter Number of Shots.");
            return;
          }
          var sCycleError = this._checkCycleTimeRange(oHeader.actualCycleTime);
          if (sCycleError) {
            MessageBox.error(sCycleError, {
              title: "Invalid Actual Cycle Time",
            });
            return;
          }
        }

        // Order type ZSTL: cycle time is only asked for, not enforced - the
        // user may continue without it (no Min/Max range applies here).
        if (
          !bCycleTimeAsked &&
          !bIsMouldOrder &&
          oView.getModel("productionOrderModel").getProperty("/orderType") ===
            ORDER_TYPE_CYCLE_TIME_REQUIRED &&
          !oHeader.actualCycleTime
        ) {
          MessageBox.confirm(
            "Actual Cycle Time has not been entered. Continue without it?",
            {
              title: "Actual Cycle Time",
              actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
              emphasizedAction: MessageBox.Action.CANCEL,
              onClose: function (sAction) {
                if (sAction === MessageBox.Action.OK) {
                  this.onSubmitOrderConfirmation(null, true);
                }
              }.bind(this),
            },
          );
          return;
        }

        if (aRows.length === 0) {
          sap.m.MessageToast.show(
            "Please add at least one operator before submitting.",
          );
          return;
        }

        if (!this._bBatchDraftSaved) {
          MessageBox.confirm(
            "No goods movement defined. Submit will apply the default " +
              "one. Continue?",
            {
              title: "No Goods Movement Defined",
              actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
              emphasizedAction: MessageBox.Action.OK,
              onClose: function (sAction) {
                if (sAction === MessageBox.Action.OK) {
                  this._autoApplyDefaultConsumptionAndSubmit();
                }
              }.bind(this),
            },
          );
          return;
        }

        this._buildAndPostSubmitPayload();
      },

      // Fetches the default consumption details for the current
      // order/operation/yield (no dialog shown), auto-saves it as the
      // draft, then proceeds with the final submit. If none is found,
      // consumption is submitted as empty.
      _autoApplyDefaultConsumptionAndSubmit: function () {
        var oView = this.getView();
        var sOrder = oView
          .getModel("operationDetailModel")
          .getProperty("/order");
        var sOperation = oView
          .getModel("viewModel")
          .getProperty("/filterOperation");
        var fTotalYield =
          oView
            .getModel("viewModel")
            .getProperty("/confirmationTotals/yieldQty") || 0;
        var o = this._getSessionParams();

        this._oConsumptionContext = {
          order: sOrder,
          operation: sOperation,
          yield: fTotalYield,
        };

        var sUrl =
          Base_url +
          "/api/productionconfirmation/consumptiondetails/" +
          sOrder +
          "/" +
          sOperation +
          "/" +
          fTotalYield +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        var fnFinish = function () {
          // Auto-save the draft (empty or not) so the submit payload's
          // npToConsumption reflects whatever was found, and continue.
          this._bBatchDraftSaved = true;
          oView.setBusy(false);
          this._buildAndPostSubmitPayload();
        }.bind(this);

        oView.setBusy(true);
        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Default consumption details:", oResponse);
            var aResults = (oResponse && oResponse.results) || [];
            aResults = aResults.map(function (oMatRow) {
              return Object.assign({}, oMatRow, {
                originalQuantity: oMatRow.Quantity,
              });
            });
            oView.setModel(
              new JSONModel({ results: aResults }),
              "consumptionModel",
            );
            this._oMaterialBatches = {};

            if (aResults.length > 0) {
              this._prefetchAllMaterialBatches(aResults, fnFinish);
            } else {
              // No consumption found — submit with consumption empty.
              fnFinish();
            }
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            console.log(
              "Default consumption details error:",
              oXHR,
              sStatus,
              sError,
            );
            sapShowError(oXHR, "Could not load consumption details.");
            // No consumption found — submit with consumption empty.
            oView.setModel(new JSONModel({ results: [] }), "consumptionModel");
            this._oMaterialBatches = {};
            fnFinish();
          }.bind(this),
        });
      },

      // ── Builds the submit payload from current models and POSTs it ────
      _buildAndPostSubmitPayload: function () {
        var oView = this.getView();
        var oHeader = oView.getModel("confirmationHeaderModel").getData();
        var aRows =
          oView.getModel("confirmationTableModel").getProperty("/results") ||
          [];
        var bIsMouldOrder =
          oView
            .getModel("productionOrderModel")
            .getProperty("/IsMouldOrder") === "X";

        var sOperationId = oView
          .getModel("viewModel")
          .getProperty("/filterOperation");
        var oOperation = oView.getModel("operationDetailModel").getData();
        var oJobCard = oView.getModel("jobCardModel").getData();
        var oTotals = oView
          .getModel("viewModel")
          .getProperty("/confirmationTotals") || {
          yieldQty: 0,
          reworkQty: 0,
          scrapQty: 0,
        };
        var o = this._getSessionParams();

        var sOrderPadded = (oOperation.order || "")
          .toString()
          .padStart(12, "0");

        // ── npToAssignment: one entry per operator, individual quantities ──
        var aAssignments = aRows.map(function (oRow) {
          return {
            shiftDate: oJobCard.shiftDt,
            shiftId: oJobCard.shiftId,
            order: sOrderPadded,
            operation: sOperationId,
            employeeId: oRow.employeeId,
            yieldQty: oRow.yieldQty,
            scrapQty: oRow.scrapQty,
            reworkQty: oRow.reworkQty,
            unit: oRow.unit,
          };
        });

        // ── npToConsumption: material info + their nonzero split batches ──
        var aConsumption = this._buildConsumptionArray(
          sOrderPadded,
          sOperationId,
          this._aDraftSelectedKeys || undefined,
        );

        var oProductionOrder = oView.getModel("productionOrderModel").getData();

        var oPayload = {
          order: sOrderPadded,
          plant: o.plant,
          employeeId: o.employeeId,
          sessionId: o.sessionId,
          batch: oProductionOrder.batch || "",
          npToOperation: [
            {
              order: sOrderPadded,
              operation: sOperationId,
              yieldQty: (parseFloat(oTotals.yieldQty) || 0).toFixed(3),
              scrapQty: (parseFloat(oTotals.scrapQty) || 0).toFixed(3),
              reworkQty: (parseFloat(oTotals.reworkQty) || 0).toFixed(3),
              postingDate: this._toODataDate(oHeader.postingDate),
              execStrtDt: this._toODataDate(oHeader.execStrtDt),
              execStrtTm: this._toIsoDuration(oHeader.execStrtTm),
              execEndDt: this._toODataDate(oHeader.execEndDt),
              execEndTm: this._toIsoDuration(oHeader.execEndTm),
              breakTime: (parseFloat(oHeader.breakTime) || 0).toFixed(3),
              breakTimeUnit: oHeader.breakTimeUnit || "HR",
              confirmationText: oHeader.confirmationText || "",
              actualCavityNo: bIsMouldOrder ? oHeader.actualCavityNo || "" : "",
              // Always present in the payload — filled in by the user for
              // mould orders, silently defaulted to 00:00:00 otherwise.
              actualCycleTime: this._toIsoDuration(
                oHeader.actualCycleTime || "00:00:00",
              ),
              numberOfShots: bIsMouldOrder
                ? parseInt(oHeader.numberOfShots, 10) || 0
                : 0,
              ConfActivity1: oOperation.ConfActivity1 || "0",
              ConfActiUnit1: oOperation.ConfActiUnit1 || "",
              ConfActivity2: oOperation.ConfActivity2 || "0",
              ConfActiUnit2: oOperation.ConfActiUnit2 || "",
              ConfActivity3: oOperation.ConfActivity3 || "0",
              ConfActiUnit3: oOperation.ConfActiUnit3 || "",
              ConfActivity4: oOperation.ConfActivity4 || "0",
              ConfActiUnit4: oOperation.ConfActiUnit4 || "",
              ConfActivity5: oOperation.ConfActivity5 || "0",
              ConfActiUnit5: oOperation.ConfActiUnit5 || "",
              ConfActivity6: oOperation.ConfActivity6 || "0",
              ConfActiUnit6: oOperation.ConfActiUnit6 || "",
              npToJobCardItem: [
                {
                  jobCard: oJobCard.jobCardNo,
                  shiftDt: oJobCard.shiftDt,
                  shiftId: oJobCard.shiftId,
                  order: sOrderPadded,
                  operation: sOperationId,
                  npToAssignment: aAssignments,
                },
              ],
              npToConsumption: aConsumption,
            },
          ],
        };

        console.log("Submitting order confirmation:", oPayload);

        var sUrl =
          Base_url + "/api/productionconfirmation/submitorderconfirmation";

        oView.setBusy(true);
        $.ajax({
          url: sUrl,
          method: "POST",
          headers: ngrokHeaders,
          contentType: "application/json",
          data: JSON.stringify(oPayload),
          success: function (oResponse) {
            console.log("Order confirmation submitted:", oResponse);

            var sMsg = "Order confirmation submitted successfully.";
            try {
              var oMsg = JSON.parse(oResponse.message);
              sMsg = oMsg.message || sMsg;
            } catch (e) {
              if (oResponse && oResponse.message) {
                sMsg = oResponse.message;
              }
            }
            MessageBox.success(sMsg, {
              title: "Order Confirmation",
              onClose: function () {
                this.onClearFilter();
              }.bind(this),
            });
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            console.log("Order confirmation submit error:",
              oXHR,
              sStatus,
              sError,
            );
            sapShowError(oXHR, "Failed to submit order confirmation.");
          },
          complete: function () {
            oView.setBusy(false);
          },
        });
      },

      // ── Clear Filter ─────────────────────────────────────────────────
      onClearFilter: function () {
        var oModel = this.getView().getModel("viewModel");
        var sToday = new Date().toISOString().split("T")[0];

        oModel.setProperty("/filterOrder", "");
        oModel.setProperty("/filterDate", sToday);
        oModel.setProperty("/filterShift", "");
        oModel.setProperty("/filterOperation", "");
        oModel.setProperty("/operationEnabled", false);
        oModel.setProperty("/operationDetailLoaded", false);
        oModel.setProperty("/selectedOperatorLabel", "");
        oModel.setProperty("/orderLoaded", false);
        oModel.setProperty("/filtersDirty", false);
        this._oMaterialBatches = {};
        this._oConsumptionContext = null;
        this._bBatchDraftSaved = false;
        this._aDraftSelectedKeys = null;
        this._fLastActivityYield = null;
        this._sScannedJobCardId = null;
        oModel.setProperty("/confirmationTotals", {
          yieldQty: 0,
          reworkQty: 0,
          scrapQty: 0,
        });

        this.getView().setModel(
          new JSONModel({ results: [] }),
          "operationListModel",
        );
        this.getView().setModel(
          new JSONModel({ order: "", houseId: "", houseDesc: "" }),
          "productionOrderModel",
        );
        this.getView().setModel(new JSONModel({}), "operationDetailModel");
        this.getView().setModel(
          new JSONModel({ results: [] }),
          "operatorAssignmentModel",
        );
        this.getView().setModel(
          new JSONModel({ results: [] }),
          "confirmationTableModel",
        );
        this.getView().setModel(
          new JSONModel({
            postingDate: sToday,
            execStrtDt: "",
            execStrtTm: "",
            execEndDt: "",
            execEndTm: "",
            breakTime: "",
            breakTimeUnit: "HR",
            confirmationText: "",
            actualCavityNo: "",
            actualCycleTime: "",
            numberOfShots: "",
          }),
          "confirmationHeaderModel",
        );

        var oOrderInput = this.byId("orderFilterInput");
        if (oOrderInput) {
          oOrderInput.setValue("");
        }
        // dateFilterInput is bound to /filterDate (set above), so it
        // refreshes itself.
        var oShiftSelect = this.byId("shiftSelect");
        if (oShiftSelect) {
          oShiftSelect.setSelectedKey("");
        }
        var oOperationSelect = this.byId("operationSelect");
        if (oOperationSelect) {
          oOperationSelect.setSelectedKey("");
        }

        // Scrolling down to Submit snaps the header shut; make sure the
        // (now empty) filter bar and scan field are visible again.
        var oPage = this.byId("dynamicPage");
        if (oPage) {
          oPage.setHeaderExpanded(true);
        }

        sap.m.MessageToast.show("Filters cleared.");
      },

      // ── Apply Filter ────────────────────────────────────────────────
      onApplyFilter: function () {
        var oModel = this.getView().getModel("viewModel");
        var sOrderId = (oModel.getProperty("/filterOrder") || "").trim();
        var sFilterDate = oModel.getProperty("/filterDate");
        var sShiftId = (oModel.getProperty("/filterShift") || "").trim();
        var sOperationId = (
          oModel.getProperty("/filterOperation") || ""
        ).trim();

        if (!sOrderId) {
          sap.m.MessageToast.show("Please enter an Order ID.");
          return;
        }
        if (!sFilterDate) {
          sap.m.MessageToast.show("Please select a date.");
          return;
        }
        if (!sShiftId) {
          sap.m.MessageToast.show("Please enter a shift.");
          return;
        }
        if (!sOperationId) {
          sap.m.MessageToast.show("Please select an operation.");
          return;
        }

        this._applyFilters(sOrderId, sFilterDate, sShiftId, sOperationId);
      },

      // ── Shared filter-apply logic (manual Apply click or URL deep link) ──
      // fnDone (optional) runs once both API calls have settled.
      _applyFilters: function (
        sOrderId,
        sFilterDate,
        sShiftId,
        sOperationId,
        fnDone,
      ) {
        var oModel = this.getView().getModel("viewModel");
        var sToday = new Date().toISOString().split("T")[0];
        oModel.setProperty("/filtersDirty", false);

        // Operation dropdown is repopulated once fresh order details come
        // back; keep the previously chosen operation (if any) so it can be
        // re-matched against the freshly loaded job card once both calls
        // complete below.
        oModel.setProperty("/operationEnabled", false);
        oModel.setProperty("/operationDetailLoaded", false);
        oModel.setProperty("/selectedOperatorLabel", "");
        this._oMaterialBatches = {};
        this._oConsumptionContext = null;
        this._bBatchDraftSaved = false;
        this._aDraftSelectedKeys = null;
        this._fLastActivityYield = null;
        oModel.setProperty("/confirmationTotals", {
          yieldQty: 0,
          reworkQty: 0,
          scrapQty: 0,
        });
        this.getView().setModel(
          new JSONModel({ results: [] }),
          "operationListModel",
        );
        this.getView().setModel(new JSONModel({}), "operationDetailModel");
        this.getView().setModel(
          new JSONModel({ results: [] }),
          "operatorAssignmentModel",
        );
        this.getView().setModel(
          new JSONModel({ results: [] }),
          "confirmationTableModel",
        );
        this.getView().setModel(
          new JSONModel({
            postingDate: sToday,
            execStrtDt: "",
            execStrtTm: "",
            execEndDt: "",
            execEndTm: "",
            breakTime: "",
            breakTimeUnit: "HR",
            confirmationText: "",
            actualCavityNo: "",
            actualCycleTime: "",
            numberOfShots: "",
          }),
          "confirmationHeaderModel",
        );

        // Prefer the Job Card No captured from a QR scan, if any; only
        // fall back to concatenating {OrderNo}-{yyyyMMdd}-{ShiftId} when
        // scanning didn't provide one (sFilterDate is already
        // yyyy-MM-dd — DatePicker valueFormat).
        var jobCardId = this._sScannedJobCardId;
        if (!jobCardId) {
          var sJobCardDate = (sFilterDate || "").split("-").join("");
          jobCardId = [sOrderId, sJobCardDate, sShiftId]
            .filter(Boolean)
            .join("-");
        }
        console.log("Job Card ID:", jobCardId);

        // Both calls run independently, but rendering the selected
        // operation needs data from both of them — wait for whichever
        // finishes last before matching/rendering, to avoid a race where
        // operationListModel (order details) is still empty when the
        // job card details callback fires first.
        var iPending = 2;
        var fnAfterBoth = function () {
          iPending--;
          if (iPending === 0) {
            this.getView().setBusy(false);
            if (sOperationId) {
              this._renderOperationDetails(sOperationId);
            }
            if (fnDone) {
              fnDone();
            }
          }
        }.bind(this);

        this.getView().setBusy(true);
        this._loadOrderDetails(sOrderId, fnAfterBoth, sOperationId);
        this._loadJobCardDetails(jobCardId, fnAfterBoth);
        // Independent of the two calls above (does not hold the busy overlay)
        if (sOperationId) {
          this._loadReworkPool(sOrderId, sOperationId, sShiftId, sFilterDate);
        }
      },

      // ── Rework pool (fetched on Apply, independent call) ──
      _loadReworkPool: function (sOrderId, sOperationId, sShiftId, sFilterDate) {
        var o = this._getSessionParams();
        // yyyy-MM-ddT00:00:00 (colons URL-encoded for the path)
        this._oReworkCtx = { order: sOrderId, operation: sOperationId, shift: sShiftId, date: sFilterDate };
        var sShiftDate = encodeURIComponent((sFilterDate || "") + "T00:00:00");
        var sUrl =
          Base_url +
          "/api/productionconfirmation/reworkpool/" +
          o.employeeId +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          sOrderId +
          "/" +
          sOperationId +
          "/" +
          sShiftId +
          "/" +
          sShiftDate;

        this._setReworkPool([]);
        this._loadSavedRework(sUrl.replace("/reworkpool/", "/savedrework/"));

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Rework pool:", oResponse);
            this._setReworkPool((oResponse && oResponse.results) || []);
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Rework pool.");
            console.log("Rework pool error:", oXHR, sStatus, sError);
          },
        });
      },

      // Re-fetches the pool header and the saved list WITHOUT touching the
      // operator rows / Exec fields the user is still working on.
      _refreshReworkData: function (sOrderId, sOperationId, sShiftId, sFilterDate) {
        var o = this._getSessionParams();
        var sTail =
          "/" + o.employeeId + "/" + o.plant + "/" + o.sessionId + "/" +
          sOrderId + "/" + sOperationId + "/" + sShiftId + "/" +
          encodeURIComponent((sFilterDate || "") + "T00:00:00");
        var sBase = Base_url + "/api/productionconfirmation/";
        this._loadSavedRework(sBase + "savedrework" + sTail);
        $.ajax({
          url: sBase + "reworkpool" + sTail,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            var aRows = ((oResponse && oResponse.results) || []).map(function (r) {
              var x = Object.assign({}, r);
              delete x.__metadata;
              delete x.npToEntries;
              return x;
            });
            this.getView().setModel(
              new JSONModel({ results: aRows, header: aRows[0] || {} }),
              "reworkPoolModel",
            );
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not refresh rework pool.");
            console.log("Rework pool refresh error:", oXHR, sStatus, sError);
          },
        });
      },

      // ── Saved rework (same path parameters as the rework pool) ──
      _loadSavedRework: function (sUrl) {
        var oView = this.getView();
        oView.setModel(new JSONModel({ results: [] }), "savedReworkModel");
        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Saved rework:", oResponse);
            oResponse = oResponse || {};
            var aRows = ((oResponse && oResponse.results) || []).map(function (r) {
              var o = Object.assign({}, r);
              delete o.__metadata;
              // display-ready values
              o.shiftDateFmt = this._odataDateToDisplay(o.Shtdt);
              o.startFmt =
                this._odataDateToDisplay(o.StartDate) + " " +
                this.formatDurationHMS(o.StartTime);
              o.endFmt =
                this._odataDateToDisplay(o.EndDate) + " " +
                this.formatDurationHMS(o.EndTime);
              o.createdFmt =
                this._odataDateToDisplay(o.CreatedDate) + " " +
                this.formatDurationHMS(o.CreatedTime);
              return o;
            }.bind(this));
            oView.setModel(new JSONModel({ results: aRows }), "savedReworkModel");
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Saved rework.");
            console.log("Saved rework error:", oXHR, sStatus, sError);
          },
        });
      },

      // "/Date(1796601600000)/" -> "dd.MM.yyyy" (UTC, as the backend sends
      // midnight UTC dates). "" when blank.
      _odataDateToDisplay: function (sOData) {
        var m = /\/Date\((-?\d+)\)\//.exec(sOData || "");
        if (!m) { return ""; }
        var d = new Date(parseInt(m[1], 10));
        var p = function (n) { return String(n).padStart(2, "0"); };
        return p(d.getUTCDate()) + "." + p(d.getUTCMonth() + 1) + "." + d.getUTCFullYear();
      },

      // Pulls the readable backend message out of a failed ajax call.
      _getApiErrorMessage: function (oXHR) {
        var o = oXHR && oXHR.responseJSON;
        if (!o && oXHR && oXHR.responseText) {
          try { o = JSON.parse(oXHR.responseText); } catch (e) { /* not JSON */ }
        }
        var sMsg =
          (o && typeof o.message === "string" && o.message) ||
          (o && o.error && o.error.error && o.error.error.message &&
            (o.error.error.message.value || o.error.error.message)) ||
          (o && o.error && o.error.message &&
            (o.error.message.value || o.error.message));
        if (typeof sMsg !== "string" || !sMsg) {
          sMsg = (oXHR && oXHR.responseText) || "Request failed.";
        }
        return sMsg;
      },

      // Builds the rework models from the rework pool response. The panel
      // header (lot, defect points, done / open qty) shows the first pool
      // entry; operators are added later through the value help.
      _setReworkPool: function (aRows) {
        var aClean = aRows.map(function (r) {
          var o = Object.assign({}, r);
          delete o.__metadata;
          delete o.npToEntries;
          return o;
        });
        var oView = this.getView();
        oView.setModel(
          new JSONModel({ results: aClean, header: aClean[0] || {} }),
          "reworkPoolModel",
        );
        oView.setModel(
          new JSONModel({ results: [], total: 0 }),
          "reworkOperatorModel",
        );
        oView.setModel(
          new JSONModel({
            execStrtDt: "",
            execStrtTm: "",
            execEndDt: "",
            execEndTm: "",
          }),
          "reworkHeaderModel",
        );
        oView.getModel("viewModel").setProperty("/selectedReworkOperatorLabel", "");
      },

      _updateReworkTotals: function () {
        var oModel = this.getView().getModel("reworkOperatorModel");
        var fTotal = (oModel.getProperty("/results") || []).reduce(function (f, r) {
          return f + (parseFloat(r.reworkQty) || 0);
        }, 0);
        oModel.setProperty("/total", Math.round(fTotal * 1000) / 1000);
      },

      onOpenReworkOperatorValueHelp: function () {
        if (!this.getView().getModel("reworkPoolModel").getProperty("/header/Prueflos")) {
          MessageBox.warning("No rework pool entry is available for this selection.");
          return;
        }
        if (!this._oReworkOperatorDialog) {
          this._oReworkOperatorDialog = sap.ui.xmlfragment(
            "productionconfirmation.view.ReworkOperatorValueHelp",
            this,
          );
          this.getView().addDependent(this._oReworkOperatorDialog);
        }
        this._oReworkOperatorDialog.open();
      },

      onReworkOperatorConfirm: function (oEvent) {
        var oItem = oEvent.getParameter("selectedItem");
        if (!oItem) { return; }
        var oOperator = oItem.getBindingContext("operatorAssignmentModel").getObject();
        var oModel = this.getView().getModel("reworkOperatorModel");
        var aRows = oModel.getProperty("/results") || [];

        if (aRows.some(function (r) { return r.employeeId === oOperator.employeeId; })) {
          sap.m.MessageToast.show(oOperator.employeeId + " is already added to the table.");
          return;
        }
        aRows.push({
          employeeId: oOperator.employeeId,
          employeeName: oOperator.employeeName || "",
          houseId: oOperator.houseId,
          reworkQty: "",
        });
        oModel.setProperty("/results", aRows);
        this._updateReworkTotals();
        this.getView().getModel("viewModel").setProperty("/selectedReworkOperatorLabel", "");
      },

      onRemoveReworkOperator: function (oEvent) {
        var oCtx = oEvent.getSource().getBindingContext("reworkOperatorModel");
        var oModel = oCtx.getModel();
        var aRows = oModel.getProperty("/results") || [];
        aRows.splice(parseInt(oCtx.getPath().split("/").pop(), 10), 1);
        oModel.setProperty("/results", aRows);
        this._updateReworkTotals();
      },

      // Rework Qty per operator: numeric, and the total across operators
      // must not exceed the Open Qty of the rework pool entry. A bad value
      // is cleared.
      onReworkQtyChange: function (oEvent) {
        var oCtx = oEvent.getSource().getBindingContext("reworkOperatorModel");
        var oModel = oCtx.getModel();
        var sVal = String(oCtx.getProperty("reworkQty") || "").trim();
        var fOpen = parseFloat(
          this.getView().getModel("reworkPoolModel").getProperty("/header/OpenQty"),
        ) || 0;
        var sMsg = "";

        if (sVal !== "") {
          var f = Number(sVal);
          if (isNaN(f) || f < 0) {
            sMsg = "Rework Qty must be a number of 0 or more.";
          } else {
            var fOthers = (oModel.getProperty("/results") || []).reduce(function (s, r, i) {
              var bSelf = "/results/" + i === oCtx.getPath();
              return s + (bSelf ? 0 : parseFloat(r.reworkQty) || 0);
            }, 0);
            if (fOthers + f > fOpen) {
              sMsg =
                "Total rework quantity (" +
                Math.round((fOthers + f) * 1000) / 1000 +
                ") cannot exceed the Open Qty (" + fOpen + ").";
            }
          }
        }
        if (sMsg) {
          oModel.setProperty(oCtx.getPath() + "/reworkQty", "");
          this._updateReworkTotals();
          MessageBox.error(sMsg, { title: "Invalid Rework Qty" });
          return;
        }
        this._updateReworkTotals();
      },

      // Saves the rework of ONE operator row (the Submit button in that
      // row's Actions column).
      onSubmitRework: function (oEvent) {
        var oView = this.getView();
        var oCtx = oEvent.getSource().getBindingContext("reworkOperatorModel");
        var oRow = oCtx.getObject();
        var oHeader = oView.getModel("reworkPoolModel").getProperty("/header") || {};
        var oExec = oView.getModel("reworkHeaderModel").getData();

        if (!oHeader.Prueflos) {
          MessageBox.error("No rework pool entry is available to submit.");
          return;
        }
        if (!(parseFloat(oRow.reworkQty) > 0)) {
          MessageBox.error("Enter a rework quantity for " + oRow.employeeId + " before submitting.");
          return;
        }
        // Exec start / end are optional; the order check only applies when
        // all four are filled.
        if (
          oExec.execStrtDt && oExec.execStrtTm &&
          oExec.execEndDt && oExec.execEndTm &&
          oExec.execEndDt + "T" + oExec.execEndTm <
            oExec.execStrtDt + "T" + oExec.execStrtTm
        ) {
          MessageBox.error("Exec End must not be before Exec Start.");
          return;
        }

        var o = this._getSessionParams();
        var oPayload = {
          Aufnr: oHeader.Aufnr,
          Vornr: oHeader.Vornr,
          Shfid: oHeader.Shfid,
          Shtdt: oHeader.Shtdt,
          OperEmpid: oRow.employeeId,
          RwkQty: String(oRow.reworkQty),
          StartDate: this._toODataDate(oExec.execStrtDt),
          StartTime: this._toIsoDuration(oExec.execStrtTm),
          EndDate: this._toODataDate(oExec.execEndDt),
          EndTime: this._toIsoDuration(oExec.execEndTm),
          Empid: o.employeeId,
          Sesid: o.sessionId,
        };
        console.log("Save rework payload:", oPayload);

        oView.setBusy(true);
        $.ajax({
          url: Base_url + "/api/productionconfirmation/saverework",
          method: "POST",
          headers: ngrokHeaders,
          contentType: "application/json",
          data: JSON.stringify(oPayload),
          success: function (oResponse) {
            console.log("Rework saved for " + oPayload.OperEmpid + ":", oResponse);
            MessageBox.success("Rework saved for " + oPayload.OperEmpid + ".", {
              title: "Submit Rework",
              onClose: function () {
                // the saved row leaves the table; pool and saved list refresh
                var oModel = oView.getModel("reworkOperatorModel");
                var aRows = (oModel.getProperty("/results") || []).filter(function (r) {
                  return r.employeeId !== oPayload.OperEmpid;
                });
                oModel.setProperty("/results", aRows);
                this._updateReworkTotals();
                var c = this._oReworkCtx;
                if (c) {
                  this._refreshReworkData(c.order, c.operation, c.shift, c.date);
                }
              }.bind(this),
            });
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            console.log("Save rework error for " + oPayload.OperEmpid + ":", oXHR, sStatus, sError);
            sapShowError(oXHR, this._getApiErrorMessage(oXHR), {
              title: "Rework Not Saved",
            });
          }.bind(this),
          complete: function () {
            oView.setBusy(false);
          },
        });
      },

      // Delete one saved rework entry (confirm first).
      onDeleteSavedRework: function (oEvent) {
        var oRow = oEvent
          .getSource()
          .getBindingContext("savedReworkModel")
          .getObject();
        MessageBox.confirm(
          "Delete the saved rework of " + oRow.OperEmpid + " (" + oRow.RwkQty + " " + oRow.Meins + ")?",
          {
            title: "Delete Rework",
            actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
            emphasizedAction: MessageBox.Action.DELETE,
            onClose: function (sAction) {
              if (sAction !== MessageBox.Action.DELETE) { return; }
              var o = this._getSessionParams();
              var oView = this.getView();
              var sUrl =
                Base_url +
                "/api/productionconfirmation/deleterework/" +
                encodeURIComponent(oRow.RwkId) +
                "?employeeId=" + encodeURIComponent(o.employeeId) +
                "&sessionId=" + encodeURIComponent(o.sessionId);
              oView.setBusy(true);
              $.ajax({
                url: sUrl,
                method: "DELETE",
                headers: ngrokHeaders,
                success: function (oResponse) {
                  console.log("Rework deleted:", oRow.RwkId, oResponse);
                  MessageBox.success("Rework of " + oRow.OperEmpid + " deleted.", {
                    title: "Delete Rework",
                    onClose: function () {
                      var c = this._oReworkCtx;
                      if (c) {
                        this._refreshReworkData(c.order, c.operation, c.shift, c.date);
                      }
                    }.bind(this),
                  });
                }.bind(this),
                error: function (oXHR, sStatus, sError) {
                  console.log("Delete rework error:", oXHR, sStatus, sError);
                  sapShowError(oXHR, this._getApiErrorMessage(oXHR), {
                    title: "Rework Not Deleted",
                  });
                }.bind(this),
                complete: function () {
                  oView.setBusy(false);
                },
              });
            }.bind(this),
          },
        );
      },

      // ── Match selected operation against order details (header) and
      //     job card (operator panels), and render both independently ──
      _renderOperationDetails: function (sOperationId) {
        var oView = this.getView();

        // Header fields come only from npToOperation (order details API),
        // already extracted into operationListModel by _loadOrderDetails.
        var aOperations =
          oView.getModel("operationListModel").getProperty("/results") || [];
        var oOperation = aOperations.find(function (o) {
          return o.operation === sOperationId;
        });

        // Operator panels come only from the job card's npToItem/
        // npToAssignment (job card details API).
        var aItems = oView.getModel("jobCardModel").getProperty("/items") || [];
        var oItem = aItems.find(function (o) {
          return o.operation === sOperationId;
        });
        var aAssignments =
          (oItem && oItem.npToAssignment && oItem.npToAssignment.results) || [];
        // operatorAssignmentModel is the source list offered in the value
        // help dialog — pre-format planned hours for display there.
        aAssignments = aAssignments.map(
          function (oAssign) {
            return Object.assign({}, oAssign, {
              plannedHrsFmt: this.formatDuration(oAssign.plannedHrs),
            });
          }.bind(this),
        );

        if (!oOperation) {
          oView
            .getModel("viewModel")
            .setProperty("/operationDetailLoaded", false);
          oView.setModel(new JSONModel({}), "operationDetailModel");
          oView.setModel(
            new JSONModel({ results: [] }),
            "operatorAssignmentModel",
          );
          oView.setModel(
            new JSONModel({ results: [] }),
            "confirmationTableModel",
          );
          sap.m.MessageToast.show(
            "No operation details found for operation " + sOperationId + ".",
          );
          return;
        }

        oOperation = Object.assign({}, oOperation, {
          activities: this._buildActivityList(oOperation),
        });

        oView.setModel(new JSONModel(oOperation), "operationDetailModel");
        oView.setModel(
          new JSONModel({ results: aAssignments }),
          "operatorAssignmentModel",
        );
        // Confirmation table starts empty — operators are added one at a
        // time via the value help (onOpenOperatorValueHelp).
        oView.setModel(
          new JSONModel({ results: [] }),
          "confirmationTableModel",
        );
        oView.getModel("viewModel").setProperty("/operationDetailLoaded", true);

        if (!oItem) {
          sap.m.MessageToast.show(
            "No job card item found for operation " + sOperationId + ".",
          );
        }

        // Keep the dropdown visually showing the operation it was
        // rendered for (a fresh items binding can clear the UI selection).
        var oOperationSelect = this.byId("operationSelect");
        if (oOperationSelect) {
          oOperationSelect.setSelectedKey(sOperationId);
        }
      },

      // ── Physical QR scanner input (keyboard wedge, sends Enter) ──────────
      // Focus the scan field once the view is first rendered so the very
      // first scan lands in it.
      onAfterRendering: function () {
        if (!this._bScanFocusDone) {
          this._bScanFocusDone = true;
          this._focusScanInput();
        }
      },

      _focusScanInput: function () {
        var oInput = this.byId("qrScanInput");
        if (oInput) {
          setTimeout(function () {
            oInput.focus();
          }, 0);
        }
      },

      // Enter on the scan field: parse the QR payload, fill the Order /
      // Date / Shift filters from it and apply them. The field is always
      // cleared and refocused, whether the scan was valid or not.
      onQrScanSubmit: function (oEvent) {
        var oInput = oEvent.getSource();
        var sRaw = (oInput.getValue() || "").trim();
        oInput.setValue("");

        if (!sRaw) {
          this._focusScanInput();
          return;
        }

        var oScan = this._parseScanData(sRaw);
        if (oScan.error) {
          MessageBox.error(oScan.error, {
            title: "Invalid QR Code",
            onClose: this._focusScanInput.bind(this),
          });
          return;
        }

        var oModel = this.getView().getModel("viewModel");
        oModel.setProperty("/filterOrder", oScan.orderNo);
        oModel.setProperty("/filterDate", oScan.filterDate);
        oModel.setProperty("/filterShift", oScan.shiftId);
        // The QR carries no operation — drop any previous pick so a later
        // Apply can't silently reuse it for this new order.
        oModel.setProperty("/filterOperation", "");
        var oOperationSelect = this.byId("operationSelect");
        if (oOperationSelect) {
          oOperationSelect.setSelectedKey("");
        }
        this._sScannedJobCardId = oScan.jobCardId || null;

        this._applyFilters(
          oScan.orderNo,
          oScan.filterDate,
          oScan.shiftId,
          "",
          this._focusScanInput.bind(this),
        );
      },

      // Validates the scanned text. Expected JSON:
      //   { "Order No", "Shift Date" (DD.MM.YYYY), "Shift ID", "Job Card"? }
      // Returns { orderNo, filterDate (yyyy-MM-dd), shiftId, jobCardId } or
      // { error } with a user-facing message.
      _parseScanData: function (sRaw) {
        var oScanned = null;
        try {
          oScanned = JSON.parse(sRaw);
        } catch (e) {
          oScanned = null;
        }
        if (!oScanned || typeof oScanned !== "object" || Array.isArray(oScanned)) {
          return {
            error:
              "The scanned value is not valid job card data. Expected " +
              "Order No, Shift Date and Shift ID.",
          };
        }

        var fnRead = function (sKey) {
          var v = oScanned[sKey];
          return v === null || v === undefined ? "" : String(v).trim();
        };
        var sOrderNo = fnRead("Order No");
        var sShiftDate = fnRead("Shift Date");
        var sShiftId = fnRead("Shift ID");

        var aMissing = [];
        if (!sOrderNo) aMissing.push("Order No");
        if (!sShiftDate) aMissing.push("Shift Date");
        if (!sShiftId) aMissing.push("Shift ID");
        if (aMissing.length) {
          return {
            error: "The scanned value is missing: " + aMissing.join(", ") + ".",
          };
        }

        var sIso = this._normalizeF4Date(sShiftDate);
        var oDate = sIso ? new Date(sIso + "T00:00:00Z") : null;
        if (
          !oDate ||
          isNaN(oDate.getTime()) ||
          oDate.toISOString().slice(0, 10) !== sIso
        ) {
          return {
            error:
              'Shift Date "' + sShiftDate + '" is not a valid date (DD.MM.YYYY).',
          };
        }

        // Only check the shift when the plant's shift list has loaded.
        var aShifts =
          this.getView().getModel("shiftListModel").getProperty("/results") ||
          [];
        if (
          aShifts.length &&
          !aShifts.some(function (o) {
            return String(o.shiftId) === sShiftId;
          })
        ) {
          return { error: 'Shift "' + sShiftId + '" is not defined for this plant.' };
        }

        return {
          orderNo: sOrderNo,
          filterDate: sIso,
          shiftId: sShiftId,
          jobCardId: fnRead("Job Card"),
        };
      },

      // ── Order ID Scanner (QR / Barcode) ─────────────────────────────
      onScanOrderId: function () {
        // Start every scan from a clean slate.
        this.onClearFilter();

        if (typeof Html5Qrcode === "undefined") {
          MessageBox.error(
            "Scanner library failed to load. Please check your internet connection.",
          );
          return;
        }

        const that = this;

        if (!this._oScanDialog) {
          this._oScanDialog = new Dialog({
            title: "Scan Order ID",
            contentWidth: "360px",
            content: [
              new HTML({
                content: '<div id="orderScanReader" style="width:100%;"></div>',
              }),
            ],
            beginButton: new sap.m.Button({
              text: "Cancel",
              icon: "sap-icon://decline",
              type: "Negative",
              press: function () {
                that._stopScanner();
                that._oScanDialog.close();
              },
            }),
            afterClose: function () {
              that._stopScanner();
            },
          });
          this.getView().addDependent(this._oScanDialog);
        }

        this._oScanDialog.open();

        // Give the dialog a moment to render the HTML container before
        // attaching the camera to it.
        setTimeout(function () {
          that._startScanner();
        }, 300);
      },

      _startScanner: function () {
        const that = this;
        this._bScanHandled = false;

        this._oHtml5Qrcode = new Html5Qrcode("orderScanReader");
        this._oHtml5Qrcode
          .start(
            { facingMode: "environment" },
            {
              fps: 10,
              qrbox: { width: 250, height: 150 },
            },
            function onScanSuccess(decodedText /*, decodedResult*/) {
              if (that._bScanHandled) {
                return;
              }
              that._bScanHandled = true;
              console.log("Scanned data:", decodedText);

              that._stopScanner();
              if (that._oScanDialog) {
                that._oScanDialog.close();
              }

              that._applyScannedOrder(decodedText);
            },
            function onScanFailure() {
              // ignore per-frame decode failures
            },
          )
          .catch(function (err) {
            MessageBox.error(
              "Unable to access the camera for scanning: " + err,
            );
          });
      },

      _applyScannedOrder: function (sDecodedText) {
        var oScanned = null;
        try {
          oScanned = JSON.parse(sDecodedText);
        } catch (e) {
          oScanned = null;
        }
        console.log("Parsed scanned data:", oScanned || sDecodedText);

        var sOrderNo = oScanned ? oScanned["Order No"] : sDecodedText;
        sOrderNo = (sOrderNo || "").toString().trim();

        if (!sOrderNo) {
          MessageBox.error(
            "Could not read an Order No. from the scanned code.",
          );
          return;
        }

        var sShiftDateRaw = oScanned ? oScanned["Shift Date"] : null;
        var sShiftId = oScanned ? oScanned["Shift ID"] : null;
        sShiftId = sShiftId ? sShiftId.toString().trim() : "";

        // If the scan carries the Job Card No directly, use it as-is on
        // the next Apply instead of concatenating order/date/shift.
        var sScannedJobCard = oScanned ? oScanned["Job Card"] : null;
        this._sScannedJobCardId = sScannedJobCard
          ? sScannedJobCard.toString().trim()
          : null;

        // Convert "dd.MM.yyyy" -> "yyyy-MM-dd" (DatePicker valueFormat)
        var sFilterDate = null;
        if (sShiftDateRaw) {
          var aParts = sShiftDateRaw.toString().trim().split(".");
          if (aParts.length === 3) {
            sFilterDate =
              aParts[2] +
              "-" +
              aParts[1].padStart(2, "0") +
              "-" +
              aParts[0].padStart(2, "0");
          }
        }

        var oModel = this.getView().getModel("viewModel");
        oModel.setProperty("/filterOrder", sOrderNo);

        var oOrderInput = this.byId("orderFilterInput");
        if (oOrderInput) {
          oOrderInput.setValue(sOrderNo);
        }

        if (sFilterDate) {
          // dateFilterInput is bound to /filterDate, so it refreshes itself.
          oModel.setProperty("/filterDate", sFilterDate);
        } else {
          sFilterDate = oModel.getProperty("/filterDate");
        }

        if (sShiftId) {
          // selectedKey is two-way bound to /filterShift, so the Select
          // picks this up automatically once shiftListModel is loaded.
          oModel.setProperty("/filterShift", sShiftId);
        } else {
          sShiftId = oModel.getProperty("/filterShift");
        }

        this._markFiltersDirty();

        // Order details are only fetched on Apply — scanning just
        // auto-populates the Operation dropdown so the user can pick one,
        // then click Apply to load everything else.
        this._loadOperationsOnly(sOrderNo);
      },

      _stopScanner: function () {
        if (this._oHtml5Qrcode) {
          const oScanner = this._oHtml5Qrcode;
          this._oHtml5Qrcode = null;
          oScanner.stop().then(
            function () {
              oScanner.clear();
            },
            function () {
              // scanner may already be stopped
            },
          );
        }
      },

      // ── API Calls ───────────────────────────────────────────────────
      // TODO: replace endpoint paths below with the real production
      // confirmation backend once available.

      // ── Order Details (fetched right after a QR scan) ────────────────
      _loadOrderDetails: function (sOrderId, fnCallback, sOperationId) {
        var o = this._getSessionParams();
        var sUrl =
          Base_url +
          "/api/productionconfirmation/orderdetails/" +
          sOrderId +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Order details:", oResponse);

            var aResults = (oResponse && oResponse.results) || [];
            var oOrder = aResults[0];
            if (!oOrder) {
              this.getView()
                .getModel("viewModel")
                .setProperty("/orderLoaded", false);
              if (fnCallback) fnCallback(oResponse);
              return;
            }

            var oData = Object.assign({}, oOrder);
            delete oData.__metadata;

            // Operations live under npToOperation.results — pull them out
            // into the operation dropdown, drop the nested OData artifacts.
            var aOperations =
              (oData.npToOperation && oData.npToOperation.results) || [];
            aOperations = aOperations.map(function (oOp) {
              var oItem = Object.assign({}, oOp);
              delete oItem.__metadata;
              delete oItem.npToComponent;
              delete oItem.npToJobCardItem;
              delete oItem.npToConsumption;
              return oItem;
            });
            delete oData.npToOperation;
            delete oData.npToIssue;
            delete oData.npToComponents;
            delete oData.npToReservation;
            delete oData.npToReceipts;

            this.getView().setModel(
              new JSONModel(oData),
              "productionOrderModel",
            );

            // Mould order: pre-fill Actual Cavity No from the order's Mould
            // Cavity (still editable). A zero/blank cavity is not pre-filled,
            // so the mandatory check forces a real value.
            if (oData.IsMouldOrder === "X") {
              var sMouldCavity = String(oData.MouldCavity || "").trim();
              if (parseFloat(sMouldCavity) > 0) {
                this.getView()
                  .getModel("confirmationHeaderModel")
                  .setProperty("/actualCavityNo", sMouldCavity);
              }
            }

            this.getView().setModel(
              new JSONModel({ results: aOperations }),
              "operationListModel",
            );

            var oViewModel = this.getView().getModel("viewModel");
            oViewModel.setProperty("/orderLoaded", true);
            oViewModel.setProperty("/operationEnabled", aOperations.length > 0);

            sap.m.MessageToast.show(
              sOperationId
                ? "Production order " +
                    oData.order +
                    " with operation " +
                    sOperationId +
                    " loaded successfully."
                : "Production order " + oData.order + " loaded successfully.",
            );

            if (fnCallback) {
              fnCallback(oResponse);
            }
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Order details.");
            console.log("Order details error:", oXHR, sStatus, sError);
            this.getView()
              .getModel("viewModel")
              .setProperty("/orderLoaded", false);
            if (fnCallback) {
              fnCallback(null);
            }
          }.bind(this),
        });
      },

      // ── Job Card Details (fetched independently, right after a QR scan) ──
      _loadJobCardDetails: function (sJobCardNo, fnCallback) {
        var o = this._getSessionParams();
        var sUrl =
          Base_url +
          "/api/productionconfirmation/jobcarddetails/" +
          sJobCardNo +
          "/" +
          o.plant +
          "/" +
          o.sessionId +
          "/" +
          o.employeeId;

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Job card details:", oResponse);

            var aResults = (oResponse && oResponse.results) || [];
            var oJobCard = aResults[0];

            if (!oJobCard) {
              this.getView().setModel(
                new JSONModel({ items: [] }),
                "jobCardModel",
              );
              if (fnCallback) fnCallback(oResponse);
              return;
            }

            // npToItem.results[] holds one entry per operation, each
            // carrying its operator assignments under npToAssignment —
            // clean out the OData metadata but keep both nested arrays
            // intact so onOperationChange + Apply can look items up later.
            var aItems = (oJobCard.npToItem && oJobCard.npToItem.results) || [];
            aItems = aItems.map(function (oRawItem) {
              var oCleanItem = Object.assign({}, oRawItem);
              delete oCleanItem.__metadata;

              var aAssignments =
                (oCleanItem.npToAssignment &&
                  oCleanItem.npToAssignment.results) ||
                [];
              aAssignments = aAssignments.map(function (oRawAssign) {
                var oCleanAssign = Object.assign({}, oRawAssign);
                delete oCleanAssign.__metadata;
                return oCleanAssign;
              });
              oCleanItem.npToAssignment = { results: aAssignments };

              return oCleanItem;
            });

            var oCleanJobCard = Object.assign({}, oJobCard);
            delete oCleanJobCard.__metadata;
            oCleanJobCard.items = aItems;
            delete oCleanJobCard.npToItem;

            this.getView().setModel(
              new JSONModel(oCleanJobCard),
              "jobCardModel",
            );

            if (fnCallback) {
              fnCallback(oResponse);
            }
          }.bind(this),
          error: function (oXHR, sStatus, sError) {
            sapShowError(oXHR, "Could not load Job card details.");
            console.log("Job card details error:", oXHR, sStatus, sError);
            this.getView().setModel(
              new JSONModel({ items: [] }),
              "jobCardModel",
            );
            if (fnCallback) {
              fnCallback(null);
            }
          }.bind(this),
        });
      },
    });
  },
);
