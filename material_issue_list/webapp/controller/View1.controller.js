sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Text",
    "sap/ui/core/HTML",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/SelectDialog",
    "sap/m/StandardListItem",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/export/Spreadsheet",
    "sap/ui/export/library",
  ],
  function (
    Controller,
    JSONModel,
    Dialog,
    Button,
    Text,
    HTML,
    MessageToast,
    MessageBox,
    SelectDialog,
    StandardListItem,
    Filter,
    FilterOperator,
    Spreadsheet,
    exportLibrary,
  ) {
    "use strict";

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    //Localhost URLs
    const Login_Url = "http://localhost:9000/index.html";
    const Issue_Details_Url = "http://localhost:9010/index.html";
    const Confirm_Receipt_Url = "http://localhost:9009/index.html";
    const Print_Issue_Slip_Url = "http://localhost:9011/index.html";

    //Internal URLs(61)
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";
    // const Issue_Details_Url =
    //   "https://romsonsfiori.incresol.com/IssueDetails/index.html";
    // const Confirm_Receipt_Url =
    //   "https://romsonsfiori.incresol.com/ReceiptConfirmation/index.html";
    // const Print_Issue_Slip_Url =
    //   "https://romsonsfiori.incresol.com/DocumentCenter/index.html";

    // Production URLs(136)
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";
    // const Issue_Details_Url =
    //   "https://webapps.romsons.com/IssueDetails/index.html";
    // const Confirm_Receipt_Url =
    //   "https://webapps.romsons.com/ReceiptConfirmation/index.html";
    // const Print_Issue_Slip_Url =
    //   "https://webapps.romsons.com/DocumentCenter/index.html";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "issue_list",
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

    return Controller.extend("materialissuelist.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "materialissuelist/images/logoNew.svg",
            );
            this.byId("logoImage").setSrc(sImageUrl);

            // focus the QR scan field once, after the first render
            if (!this._bScanFocused) {
              this._bScanFocused = true;
              this._focusScanInput(15);
            }
          }.bind(this),
        );

        this.getView().setModel(
          new JSONModel({
            employeeId: "",
            plant: "",
          }),
          "appModel",
        );

        this.getView().setModel(
          new JSONModel({
            issues: [],
            hasActiveFilters: false,
            activeFiltersText: "",
          }),
          "materialsModel",
        );

        this.getView().setModel(
          new JSONModel({
            matDoc: "",
            docYear: "",
            order: "",
            reservationNo: "",
            createdDate: "",
            issueLoc: "",
            receiveLoc: "",
            department: "",
            houseId: "",
            rcptStatus: "PENDING",
          }),
          "filterModel",
        );

        setTimeout(
          function () {
            var oCookies = this._parseCookies();

            this.getView()
              .getModel("appModel")
              .setProperty("/employeeId", oCookies["employeeId"] || "");
            this.getView()
              .getModel("appModel")
              .setProperty("/plant", oCookies["plant"] || "");

            if (this._enforceSession()) {
              this._startSessionCheck();
              this._loadIssueList();
            }
          }.bind(this),
          300,
        );
      },

      /**
       * Focuses the QR scan input, retrying until the browser actually
       * reports it as the active element (UI5 may not have it in the DOM
       * yet, or another control may grab focus during startup).
       */
      _focusScanInput: function (iTries) {
        var oInput = this.byId("qrScanInput");
        var oDom = oInput && oInput.getFocusDomRef();

        if (oDom) {
          oDom.focus();
          if (document.activeElement === oDom) {
            return;
          }
        }
        if (iTries > 0) {
          setTimeout(this._focusScanInput.bind(this, iTries - 1), 200);
        }
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      _loadIssueList: function () {
        var oCookies = this._parseCookies();
        var sEmployeeId = oCookies["employeeId"];
        var sPlant = oCookies["plant"];
        var sSessionId = oCookies["sessionId"];

        var sUrl =
          Base_url +
          "/api/materials/getIssueList/" +
          sEmployeeId +
          "/" +
          sPlant +
          "/" +
          sSessionId;

        this.byId("dynamicPage").setBusy(true);

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("🟢 Issue List response:", oResponse);

            var aHeaders =
              oResponse.results || oResponse.result || oResponse || [];

            var aIssues = aHeaders.map(function (oHeader) {
              var aItems =
                (oHeader.npToIssueItem && oHeader.npToIssueItem.results) || [];
              aItems.sort(function (a, b) {
                return (
                  parseInt(a.materialDocItem, 10) -
                  parseInt(b.materialDocItem, 10)
                );
              });
              return {
                materialDoc: oHeader.materialDoc || "",
                materialDocYear: oHeader.materialDocYear || "",
                order: oHeader.order || "",
                reservationNumber: oHeader.reservationNumber || "",
                issueSloc: oHeader.issueSloc || "",
                receiveSloc: oHeader.receiveSloc || "",
                plant: oHeader.plant || "",
                createdBy: oHeader.createdBy || "",
                createdDate: oHeader.createdDate || "",
                createdTime: oHeader.createdTime || "",
                createdDateTime: this.formatCreatedDateTime(
                  oHeader.createdDate,
                  oHeader.createdTime,
                ),
                createdDateFormatted: this.formatCreatedDate(
                  oHeader.createdDate,
                ),
                employeeId: oHeader.employeeId || "",
                houseId: oHeader.HouseId || "",
                houseDesc: oHeader.HouseDesc || "",
                rcptStatus: oHeader.RcptStatus || "",
                isReversed: oHeader.IsReversed === "X",
                department: oHeader.Department ? oHeader.Department + " - " + ((oHeader.DepartmentDesc || oHeader.departmentDesc || "").trim() || "NA") : "",
                items: aItems,
              };
            }, this);

            this._aAllIssues = aIssues;

            this.getView().setModel(
              new JSONModel({
                issues: aIssues,
                hasActiveFilters: false,
                activeFiltersText: "",
              }),
              "materialsModel",
            );

            // apply any default/active filters (e.g. Receipt Status = PENDING)
            this._applyFilters();
          }.bind(this),
          error: function (jqXHR, sTextStatus, sErrorThrown) {
            console.log(
              "🔴 Issue List request failed:",
              sTextStatus,
              sErrorThrown,
            );
            sapShowError(jqXHR, "Could not load material issues. Please try again.");
          },
          complete: function () {
            this.byId("dynamicPage").setBusy(false);
          }.bind(this),
        });
      },

      // ─────────────────────────────────────────────────────────────
      // FORMATTERS
      // ─────────────────────────────────────────────────────────────

      /**
       * Strips leading zeros from an issue/reservation number for display
       * (e.g. "0000367766" -> "367766").
       */
      formatIssueNumber: function (sNumber) {
        return (sNumber || "").replace(/^0+(?=\d)/, "");
      },

      /**
       * Returns the value as-is, or "NA" if it is empty.
       */
      // 100000 -> 1,00,000 (Indian grouping); keeps up to 3 decimals
      formatQty: function (vValue) {
        if (vValue === null || vValue === undefined || vValue === "") {
          return "";
        }
        var fValue = parseFloat(vValue);
        if (isNaN(fValue)) {
          return String(vValue);
        }
        return fValue.toLocaleString("en-IN", { maximumFractionDigits: 3 });
      },

      formatOrNA: function (sValue) {
        return sValue || "NA";
      },

      /**
       * Formats an OData date value (e.g. "/Date(1700000000000)/") as
       * DD.MM.YYYY, or "NA" if there is no date.
       */
      formatCreatedDate: function (vCreatedDate) {
        if (!vCreatedDate) {
          return "NA";
        }
        var sMatch = /\/Date\((\d+)\)\//.exec(vCreatedDate);
        var oDate = sMatch
          ? new Date(parseInt(sMatch[1], 10))
          : new Date(vCreatedDate);
        if (isNaN(oDate.getTime())) {
          return "NA";
        }
        var sDay = String(oDate.getDate()).padStart(2, "0");
        var sMonth = String(oDate.getMonth() + 1).padStart(2, "0");
        return sDay + "." + sMonth + "." + oDate.getFullYear();
      },

      /**
       * Formats an OData Edm.Time duration (e.g. "PT14H32M05S") as
       * HH:MM:SS, or "NA" if there is no time.
       */
      formatCreatedTime: function (sCreatedTime) {
        var sMatch = /^PT(\d+)H(\d+)M(\d+)S$/.exec(sCreatedTime || "");
        if (!sMatch) {
          return "NA";
        }
        return (
          sMatch[1].padStart(2, "0") +
          ":" +
          sMatch[2].padStart(2, "0") +
          ":" +
          sMatch[3].padStart(2, "0")
        );
      },

      /**
       * Combines the created date and created time into a single
       * "DD.MM.YYYY HH:MM:SS" string, or "NA" if either part is missing.
       */
      formatCreatedDateTime: function (vCreatedDate, sCreatedTime) {
        var sDate = this.formatCreatedDate(vCreatedDate);
        var sTime = this.formatCreatedTime(sCreatedTime);
        if (sDate === "NA" || sTime === "NA") {
          return "NA";
        }
        return sDate + " " + sTime;
      },

      /**
       * Filters the displayed issues by material document, order, or
       * reservation number as the user types in the global search field.
       */
      onSearchIssue: function (oEvent) {
        this._applySearch(oEvent.getParameter("newValue") || "");
      },

      /**
       * Updates the global search query and re-applies all filters.
       */
      _applySearch: function (sRawValue) {
        var sRawQuery = (sRawValue || "").trim();
        this.getView()
          .getModel("materialsModel")
          .setProperty("/searchQuery", sRawQuery);
        this._applyFilters();
      },

      /**
       * Re-runs the Apply Filters action for the current filter bar
       * values.
       */
      onApplyFilters: function () {
        this._applyFilters();
      },

      /**
       * Clears every filter bar field (but keeps the global search box
       * as-is) and re-applies the remaining filters.
       */
      onClearFilters: function () {
        this.getView().setModel(
          new JSONModel({
            matDoc: "",
            docYear: "",
            order: "",
            reservationNo: "",
            createdDate: "",
            issueLoc: "",
            receiveLoc: "",
            department: "",
            houseId: "",
            rcptStatus: "",
          }),
          "filterModel",
        );
        this._applyFilters();
      },

      /**
       * Filters the issue list by combining the global search query with
       * the individual filter bar fields (material doc, doc year, order,
       * reservation no, created date, issue loc, receive loc). All
       * conditions must match (AND).
       */
      _applyFilters: function () {
        var aAll = this._aAllIssues || [];
        var oMaterialsModel = this.getView().getModel("materialsModel");
        var oFilters = this.getView().getModel("filterModel").getData();

        var sSearchQuery = (oMaterialsModel.getProperty("/searchQuery") || "")
          .trim()
          .toUpperCase();
        var sMatDoc = (oFilters.matDoc || "").trim().toUpperCase();
        var sDocYear = (oFilters.docYear || "").trim().toUpperCase();
        var sOrder = (oFilters.order || "").trim().toUpperCase();
        var sReservationNo = (oFilters.reservationNo || "")
          .trim()
          .toUpperCase();
        var sCreatedDate = oFilters.createdDate || "";
        var sIssueLoc = (oFilters.issueLoc || "").trim().toUpperCase();
        var sReceiveLoc = (oFilters.receiveLoc || "").trim().toUpperCase();
        var sDepartment = (oFilters.department || "").trim().toUpperCase();
        var sHouseId = (oFilters.houseId || "").trim().toUpperCase();
        var sRcptStatus = (oFilters.rcptStatus || "").trim().toUpperCase();

        var sCreatedDateFormatted = sCreatedDate
          ? this.formatCreatedDate(sCreatedDate)
          : "";

        var aFiltered = aAll.filter(function (oIssue) {
          if (
            sSearchQuery &&
            (oIssue.materialDoc || "").toUpperCase().indexOf(sSearchQuery) ===
              -1 &&
            (oIssue.order || "").toUpperCase().indexOf(sSearchQuery) === -1 &&
            (oIssue.reservationNumber || "")
              .toUpperCase()
              .indexOf(sSearchQuery) === -1
          ) {
            return false;
          }

          if (
            sMatDoc &&
            (oIssue.materialDoc || "").toUpperCase().indexOf(sMatDoc) === -1
          ) {
            return false;
          }

          if (
            sDocYear &&
            (oIssue.materialDocYear || "").toUpperCase().indexOf(sDocYear) ===
              -1
          ) {
            return false;
          }

          if (
            sOrder &&
            (oIssue.order || "").toUpperCase().indexOf(sOrder) === -1
          ) {
            return false;
          }

          if (
            sReservationNo &&
            (oIssue.reservationNumber || "")
              .toUpperCase()
              .indexOf(sReservationNo) === -1
          ) {
            return false;
          }

          if (
            sCreatedDateFormatted &&
            oIssue.createdDateFormatted !== sCreatedDateFormatted
          ) {
            return false;
          }

          if (
            sIssueLoc &&
            (oIssue.issueSloc || "").toUpperCase().indexOf(sIssueLoc) === -1
          ) {
            return false;
          }

          if (
            sReceiveLoc &&
            (oIssue.receiveSloc || "").toUpperCase().indexOf(sReceiveLoc) === -1
          ) {
            return false;
          }

          if (
            sDepartment &&
            (oIssue.department || "").toUpperCase().indexOf(sDepartment) === -1
          ) {
            return false;
          }

          if (sHouseId && (oIssue.houseId || "").toUpperCase() !== sHouseId) {
            return false;
          }

          if (
            sRcptStatus &&
            (oIssue.rcptStatus || "").toUpperCase() !== sRcptStatus
          ) {
            return false;
          }

          return true;
        });

        var aActiveFilters = [];
        if (sSearchQuery) {
          aActiveFilters.push("Search: " + sSearchQuery);
        }
        if (sMatDoc) {
          aActiveFilters.push("Material Doc: " + sMatDoc);
        }
        if (sDocYear) {
          aActiveFilters.push("Doc Year: " + sDocYear);
        }
        if (sOrder) {
          aActiveFilters.push("Order: " + sOrder);
        }
        if (sReservationNo) {
          aActiveFilters.push("Reservation No: " + sReservationNo);
        }
        if (sCreatedDateFormatted) {
          aActiveFilters.push("Created Date: " + sCreatedDateFormatted);
        }
        if (sIssueLoc) {
          aActiveFilters.push("Issue Loc: " + sIssueLoc);
        }
        if (sReceiveLoc) {
          aActiveFilters.push("Receive Loc: " + sReceiveLoc);
        }
        if (sDepartment) {
          aActiveFilters.push("Department: " + sDepartment);
        }
        if (sHouseId) {
          aActiveFilters.push("House ID: " + sHouseId);
        }
        if (sRcptStatus) {
          aActiveFilters.push("Receipt Status: " + sRcptStatus);
        }

        oMaterialsModel.setProperty(
          "/hasActiveFilters",
          aActiveFilters.length > 0,
        );
        oMaterialsModel.setProperty(
          "/activeFiltersText",
          aActiveFilters.length
            ? "Active Filters — " + aActiveFilters.join(" | ")
            : "",
        );
        oMaterialsModel.setProperty("/issues", aFiltered);
      },

      /**
       * Exports every currently displayed (filtered) issue to Excel, one
       * row per issue item (issues without items get a single row).
       */
      onExportToExcel: function () {
        var aIssues =
          this.getView().getModel("materialsModel").getProperty("/issues") ||
          [];
        var aRows = [];

        aIssues.forEach(function (oIssue) {
          var oBase = {
            materialDoc: oIssue.materialDoc,
            materialDocYear: oIssue.materialDocYear,
            order: oIssue.order,
            reservationNumber: oIssue.reservationNumber,
            createdDateTime: oIssue.createdDateTime,
            houseId: oIssue.houseId,
            houseDesc: oIssue.houseDesc,
            department: oIssue.department,
            issueSloc: oIssue.issueSloc,
            receiveSloc: oIssue.receiveSloc,
            rcptStatus: oIssue.rcptStatus,
            plant: oIssue.plant,
            employeeId: oIssue.employeeId,
            createdBy: oIssue.createdBy,
          };
          var aItems = oIssue.items && oIssue.items.length ? oIssue.items : [{}];
          aItems.forEach(function (oItem) {
            aRows.push(
              Object.assign({}, oBase, {
                materialDocItem: oItem.materialDocItem,
                material: oItem.material,
                materialDesc: oItem.materialDesc,
                batch: oItem.batch,
                targetQty: parseFloat(oItem.targetQty),
                issuedQty: parseFloat(oItem.issuedQty),
                receivedQty: parseFloat(oItem.receivedQty),
                unit: oItem.unit,
                itemRevMblnr: oItem.IsReversed === "X" ? oItem.RevMblnr : "",
                itemRevMjahr: oItem.IsReversed === "X" ? oItem.RevMjahr : "",
              }),
            );
          });
        });

        if (!aRows.length) {
          MessageToast.show("No data to export.");
          return;
        }

        var oNow = new Date();
        var fnPad = function (n) {
          return String(n).padStart(2, "0");
        };
        // ":" is not allowed in file names, so the time uses "-"
        var sTimestamp =
          fnPad(oNow.getDate()) +
          "-" +
          fnPad(oNow.getMonth() + 1) +
          "-" +
          oNow.getFullYear() +
          " " +
          fnPad(oNow.getHours()) +
          "-" +
          fnPad(oNow.getMinutes());

        var EdmType = exportLibrary.EdmType;
        var fnText = function (sLabel, sProperty) {
          return { label: sLabel, property: sProperty, type: EdmType.String };
        };
        var fnQty = function (sLabel, sProperty) {
          return {
            label: sLabel,
            property: sProperty,
            type: EdmType.Number,
            delimiter: true,
            scale: 3,
          };
        };

        var oSheet = new Spreadsheet({
          workbook: {
            columns: [
              fnText("Material Doc", "materialDoc"),
              fnText("Doc Year", "materialDocYear"),
              fnText("Order", "order"),
              fnText("Reservation No", "reservationNumber"),
              fnText("Created DateTime", "createdDateTime"),
              fnText("House ID", "houseId"),
              fnText("House Desc", "houseDesc"),
              fnText("Department", "department"),
              fnText("Issue Loc", "issueSloc"),
              fnText("Receive Loc", "receiveSloc"),
              fnText("Receipt Status", "rcptStatus"),
              fnText("Plant", "plant"),
              fnText("Employee ID", "employeeId"),
              fnText("Created By", "createdBy"),
              fnText("Item", "materialDocItem"),
              fnText("Material", "material"),
              fnText("Description", "materialDesc"),
              fnText("Batch", "batch"),
              fnQty("Target Qty", "targetQty"),
              fnQty("Issued Qty", "issuedQty"),
              fnQty("Received Qty", "receivedQty"),
              fnText("UoM", "unit"),
              fnText("Reversal Doc", "itemRevMblnr"),
              fnText("Reversal Year", "itemRevMjahr"),
            ],
          },
          dataSource: aRows,
          fileName: "Material_Issues_" + sTimestamp + ".xlsx",
        });

        oSheet
          .build()
          .catch(function (oError) {
            console.log("🔴 Excel export failed:", oError);
            MessageBox.error("Excel export failed.");
          })
          .finally(function () {
            oSheet.destroy();
          });
      },

      /**
       * Parses an issue-slip QR payload such as
       * "Material Doc-4904980045,Doc Year-2026" into filter values.
       * Each "Label-Value" pair is mapped to its filterModel property.
       * Returns null when Material Doc or Doc Year is missing.
       */
      _parseIssueSlipQr: function (sText) {
        var mLabelToFilter = {
          materialdoc: "matDoc",
          docyear: "docYear",
          order: "order",
          orderno: "order",
          reservationno: "reservationNo",
          reservationnumber: "reservationNo",
          issueloc: "issueLoc",
          receiveloc: "receiveLoc",
          receivingloc: "receiveLoc",
          department: "department",
          houseid: "houseId",
          house: "houseId",
        };
        var oResult = {};

        String(sText || "")
          .split(",")
          .forEach(function (sPair) {
            var iSep = sPair.search(/[-:]/);
            if (iSep < 1) {
              return;
            }
            var sLabel = sPair
              .substring(0, iSep)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, "");
            var sValue = sPair.substring(iSep + 1).trim();
            if (mLabelToFilter[sLabel] && sValue) {
              oResult[mLabelToFilter[sLabel]] = sValue;
            }
          });

        return oResult.matDoc && oResult.docYear ? oResult : null;
      },

      /**
       * Physical scanner input: the scanner types the QR text and sends
       * Enter, which fires `submit`. Applies the parsed filters, then
       * clears and refocuses the field for the next scan.
       */
      onQrScanSubmit: function (oEvent) {
        var oInput = oEvent.getSource();
        var sText = (oInput.getValue() || "").trim();
        var fnRefocus = function () {
          oInput.setValue("");
          setTimeout(function () {
            oInput.focus();
          }, 0);
        };

        if (!sText) {
          return;
        }
        console.log("🟢 QR scan input:", sText);

        var oParsed = this._parseIssueSlipQr(sText);
        if (!oParsed) {
          oInput.setValue("");
          MessageBox.error(
            "Invalid QR code scanned. Material Doc and Doc Year are required.",
            { onClose: fnRefocus },
          );
          return;
        }

        this.getView().getModel("filterModel").setData(
          Object.assign(
            {
              matDoc: "",
              docYear: "",
              order: "",
              reservationNo: "",
              createdDate: "",
              issueLoc: "",
              receiveLoc: "",
              department: "",
              houseId: "",
              rcptStatus: "",
            },
            oParsed,
          ),
        );
        this._applyFilters();
        fnRefocus();
      },

      /**
       * Opens a camera scanner dialog (html5-qrcode/ZXing) so the user can
       * scan a barcode from a printed issue slip. On the first successful
       * decode, the camera is stopped, the raw result is logged, and the
       * decoded value is used to filter the issue list.
       */
      onScanIssueSlip: function () {
        var that = this;

        if (typeof Html5Qrcode === "undefined") {
          MessageBox.error(
            "Barcode scanner library failed to load. Please check your internet connection.",
          );
          return;
        }

        var sScannerDivId = "issueSlipScannerDiv";
        var oHTML = new HTML({
          content:
            "<div id='" + sScannerDivId + "' class='barcodeScannerBox'></div>",
        });

        var bScanHandled = false;
        var oScanner = null;

        var oDialog = new Dialog({
          title: "Scan Issue Slip",
          contentWidth: "28rem",
          resizable: false,
          draggable: true,
          content: [oHTML],
          endButton: new Button({
            text: "Close",
            type: "Reject",
            press: function () {
              oDialog.close();
            },
          }),
          afterOpen: function () {
            oScanner = new Html5Qrcode(sScannerDivId);
            oScanner
              .start(
                { facingMode: "environment" },
                { fps: 10, qrbox: { width: 250, height: 150 } },
                function (sDecodedText, oDecodedResult) {
                  if (bScanHandled) {
                    return;
                  }
                  bScanHandled = true;

                  console.log(
                    "🟢 Issue slip scan result:",
                    sDecodedText,
                    oDecodedResult,
                  );

                  var sMatDocMatch = /Material Doc-(\w+)/i.exec(
                    sDecodedText || "",
                  );
                  var sDocYearMatch = /Doc Year-(\w+)/i.exec(
                    sDecodedText || "",
                  );

                  oScanner
                    .stop()
                    .catch(function () {})
                    .finally(function () {
                      oDialog.close();

                      if (!sMatDocMatch || !sDocYearMatch) {
                        MessageBox.error("Invalid QR code scanned.");
                        return;
                      }

                      var oFilterModel = that.getView().getModel("filterModel");
                      oFilterModel.setProperty("/matDoc", sMatDocMatch[1]);
                      oFilterModel.setProperty("/docYear", sDocYearMatch[1]);
                      that._applyFilters();
                    });
                },
              )
              .catch(function (oError) {
                console.log("🔴 Could not start barcode scanner:", oError);
                MessageBox.error(
                  "Could not access the camera. Please check permissions.",
                );
                oDialog.close();
              });
          },
          afterClose: function () {
            if (oScanner && !bScanHandled) {
              oScanner.stop().catch(function () {});
            }
            oDialog.destroy();
          },
        });

        oDialog.open();
      },

      /**
       * Opens the Print Issue Slip app for the material document of the
       * issue the button was pressed in.
       */
      onPrintIssueSlip: function (oEvent) {
        var oIssue = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        window.open(
          Print_Issue_Slip_Url +
            "?doctype=issue&materialDoc=" +
            encodeURIComponent(oIssue.materialDoc) +
            "&materialDocYear=" +
            encodeURIComponent(oIssue.materialDocYear),
          "_blank",
        );
      },

      /**
       * Shows the issue details for the panel the button was pressed in.
       */
      onShowIssueDetails: function (oEvent) {
        var oIssue = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        window.open(
          Issue_Details_Url +
            "?materialDoc=" +
            encodeURIComponent(oIssue.materialDoc) +
            "&materialDocYear=" +
            encodeURIComponent(oIssue.materialDocYear),
          "_blank",
        );
      },

      /**
       * Opens the Confirm Receipt app for the order of the issue the
       * button was pressed in.
       */
      // ─────────────────────────────────────────────────────────────
      // VALUE HELP (F4)
      // GET /api/f4/<appId>/<helpId>?empid=&sesid=&plant=
      // ─────────────────────────────────────────────────────────────
      _loadF4: function (sHelpId, oExtraParams) {
        var oCookies = this._parseCookies();
        var oParams = Object.assign(
          {
            empid: oCookies["employeeId"],
            sesid: oCookies["sessionId"],
            plant: oCookies["plant"],
          },
          oExtraParams || {},
        );

        return $.ajax({
          url:
            Base_url + "/api/f4/issue_list/" + sHelpId + "?" + $.param(oParams),
          method: "GET",
          headers: ngrokHeaders,
          dataType: "json",
        });
      },

      _openValueHelp: function (sTitle, sHelpId, sFilterProp, oExtraParams) {
        var that = this;
        sapValueHelp({
          view: this.getView(),
          title: sTitle,
          request: function (oParams) {
            return that._loadF4(sHelpId, Object.assign({}, oExtraParams, oParams));
          },
          onSelect: function (oItem) {
            that.getView().getModel("filterModel").setProperty("/" + sFilterProp, oItem.key);
          },
        });
      },

      onMatDocValueHelp: function () {
        var sYear = (
          this.getView().getModel("filterModel").getProperty("/docYear") || ""
        ).trim();
        this._openValueHelp(
          "Select Material Document",
          "issue_docs",
          "matDoc",
          sYear ? { year: sYear } : {},
        );
      },

      onDocYearValueHelp: function () {
        this._openValueHelp("Select Doc Year", "issue_doc_years", "docYear");
      },

      onOrderValueHelp: function () {
        this._openValueHelp("Select Order", "orders_with_issues", "order");
      },

      onReservationValueHelp: function () {
        this._openValueHelp(
          "Select Reservation",
          "reservations_issued",
          "reservationNo",
        );
      },

      onIssueLocValueHelp: function () {
        this._openValueHelp(
          "Select Issue Location",
          "issue_stores",
          "issueLoc",
        );
      },

      onReceiveLocValueHelp: function () {
        this._openValueHelp(
          "Select Receive Location",
          "storage_locations",
          "receiveLoc",
        );
      },

      onDepartmentValueHelp: function () {
        this._openValueHelp("Select Department", "departments", "department");
      },

      onHouseValueHelp: function () {
        this._openValueHelp("Select House", "houses", "houseId");
      },

      onRcptStatusValueHelp: function () {
        this._openValueHelp(
          "Select Receipt Status",
          "issue_statuses",
          "rcptStatus",
        );
      },

      onCreateConfirm: function (oEvent) {
        var oIssue = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        window.open(
          Confirm_Receipt_Url +
            "?navType=matDoc" +
            "&materialDoc=" +
            encodeURIComponent(oIssue.materialDoc) +
            "&materialDocYear=" +
            encodeURIComponent(oIssue.materialDocYear),
          "_blank",
        );
      },

      // ─────────────────────────────────────────────────────────────
      // SESSION GUARD
      // ─────────────────────────────────────────────────────────────

      /**
       * Checks every 20 seconds whether the session cookies still exist and
       * still belong to the same user/session that was active when this
       * check started:
       * - Missing cookies -> session expired, redirect to login.
       * - Different employeeId -> another user logged in, redirect to login.
       * - Same employeeId but different sessionId -> that user started a
       *   new session (e.g. re-logged in on another tab/device); just
       *   prompt to refresh instead of forcing a re-login.
       * Clears the interval as soon as one dialog is shown so only one
       * ever appears.
       */
      _startSessionCheck: function () {
        var that = this;

        function getCookie(sName) {
          var sValue = "; " + document.cookie;
          var aParts = sValue.split("; " + sName + "=");
          if (aParts.length === 2) {
            return decodeURIComponent(aParts.pop().split(";").shift());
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

      /**
       * Runs once on init. Returns true if all required session cookies are
       * present. If any are missing, hides the view and shows a styled
       * "Unauthorized" dialog with a link back to the login page.
       */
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
        var bAuthorized = aAppIds.indexOf("issue_list") !== -1;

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

      // ─────────────────────────────────────────────────────────────
      // ACTION HANDLERS
      // ─────────────────────────────────────────────────────────────

      /**
       * Confirms logout with the user, clears all session cookies,
       * then redirects to the login page.
       */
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
        var oDialog = new Dialog({
          title: "Confirm Logout",
          type: "Message",
          state: "Warning",
          content: new Text({ text: "Are you sure you want to logout?" }),
          beginButton: new Button({
            text: "Yes",
            type: "Emphasized",
            press: function () {
              oDialog.close();
              var sExpired = "; path=/; max-age=0";
              document.cookie = "employeeId=" + sExpired;
              document.cookie = "sessionId=" + sExpired;
              document.cookie = "plant=" + sExpired;
              document.cookie = "username=" + sExpired;
              document.cookie = "appIds=" + sExpired;
              clearInterval(this._oSessionCheckTimer);
              window.location.href = Login_Url;
            }.bind(this),
          }),
          endButton: new Button({
            text: "No",
            type: "Default",
            press: function () {
              oDialog.close();
            },
          }),
          afterClose: function () {
            oDialog.destroy();
          },
        });
        oDialog.open();
      },

      // ─────────────────────────────────────────────────────────────
      // HELPERS
      // ─────────────────────────────────────────────────────────────

      /**
       * Parses document.cookie into a plain key/value object.
       * Handles URL-encoded keys and values, and '=' characters inside values.
       */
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
