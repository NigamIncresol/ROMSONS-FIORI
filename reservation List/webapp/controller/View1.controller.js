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
  ) {
    "use strict";

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    //Localhost Urls
    const Login_Url = "http://localhost:9000/index.html";
    const Reservation_Details_Url = "http://localhost:9006/index.html";
    const Material_Issue_Url = "http://localhost:9007/index.html";
    const Requisition_Slip_Url = "http://localhost:9011/index.html";

    //Internal Urls
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";
    // const Reservation_Details_Url =
    //   "https://romsonsfiori.incresol.com/ReservationDetails/index.html";
    // const Material_Issue_Url =
    //   "https://romsonsfiori.incresol.com/CreateMaterialIssue/index.html";
    // const Requisition_Slip_Url =
    //   "https://romsonsfiori.incresol.com/DocumentCenter/index.html";

    // Production URLs
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";
    // const Reservation_Details_Url =
    //   "https://webapps.romsons.com/ReservationDetails/index.html";
    // const Material_Issue_Url =
    //   "https://webapps.romsons.com/CreateMaterialIssue/index.html";
    // const Requisition_Slip_Url =
    //   "https://webapps.romsons.com/DocumentCenter/index.html";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "reservation_list",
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

    return Controller.extend("reservationlist.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "reservationlist/images/logoNew.svg",
            );
            this.byId("logoImage").setSrc(sImageUrl);
          }.bind(this),
        );

        this.getView().setModel(
          new JSONModel({
            employeeId: "",
            plant: "",
            orderId: "",
            quickSearch: "",
            filterReservationNo: "",
            filterOrder: "",
            filterCreatedDate: "",
            filterIssueLoc: "",
            filterReceivingLoc: "",
            filterDepartment: "",
            filterHouse: "",
            filterMaterial: "",
            filterStatus: "OPEN",
          }),
          "appModel",
        );

        this.getView().setModel(
          new JSONModel({
            reservations: [],
            hasActiveFilters: false,
            activeFiltersText: "",
          }),
          "materialsModel",
        );

        setTimeout(
          function () {
            var oCookies = this._parseCookies();
            this._sOrderId = this._getQueryParam("order");

            this.getView()
              .getModel("appModel")
              .setProperty("/employeeId", oCookies["employeeId"] || "");
            this.getView()
              .getModel("appModel")
              .setProperty("/plant", oCookies["plant"] || "");
            this.getView()
              .getModel("appModel")
              .setProperty("/orderId", this._sOrderId || "");

            if (this._enforceSession()) {
              this._startSessionCheck();
              this._loadMaterialIssues();
            }
          }.bind(this),
          300,
        );
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      _loadMaterialIssues: function () {
        var oCookies = this._parseCookies();
        var sEmployeeId = oCookies["employeeId"];
        var sPlant = oCookies["plant"];
        var sSessionId = oCookies["sessionId"];

        var sUrl =
          Base_url +
          "/api/materials/getReservationList/" +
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
            var aHeaders =
              oResponse.results || oResponse.result || oResponse || [];

            var aReservations = aHeaders.map(function (oHeader) {
              var aItems = (oHeader.npToItem && oHeader.npToItem.results) || [];
              aItems.sort(function (a, b) {
                return (
                  parseInt(a.reservationItemNo, 10) -
                  parseInt(b.reservationItemNo, 10)
                );
              });
              return {
                reservationNumber: oHeader.reservationNumber || "",
                plant: oHeader.plant || "",
                issueStorgaeLoc: oHeader.issueStorgaeLoc || "",
                receivingStorgaeLoc: oHeader.receivingStorgaeLoc || "",
                order: oHeader.order || "",
                createdBy: oHeader.createdBy || "",
                createdDate: oHeader.createdDate || "",
                createdTime: oHeader.createdTime || "",
                employeeId: oHeader.employeeId || "",
                department: (oHeader.department || oHeader.Department) ? (oHeader.department || oHeader.Department) + " - " + ((oHeader.departmentDesc || oHeader.DepartmentDesc || "").trim() || "NA") : "",
                houseId: oHeader.houseId || oHeader.HouseId || "",
                houseDesc: oHeader.houseDesc || oHeader.HouseDesc || "",
                resStatus:
                  oHeader.resStatus ||
                  oHeader.ResStatus ||
                  oHeader.status ||
                  "",
                items: aItems,
              };
            }, this);

            // Open first, then Partial, then Issued (stable within a status)
            var mStatusRank = { OPEN: 0, PARTIAL: 1, ISSUED: 2 };
            var fnRank = function (oRes) {
              var iRank = mStatusRank[(oRes.resStatus || "").toUpperCase()];
              return iRank === undefined ? 3 : iRank;
            };
            aReservations = aReservations
              .map(function (oRes, iIndex) {
                return { res: oRes, index: iIndex };
              })
              .sort(function (a, b) {
                return fnRank(a.res) - fnRank(b.res) || a.index - b.index;
              })
              .map(function (o) {
                return o.res;
              });

            this._aAllReservations = aReservations;

            this.getView().setModel(
              new JSONModel({
                reservations: aReservations,
                hasActiveFilters: false,
                activeFiltersText: "",
              }),
              "materialsModel",
            );

            // Apply whatever filters are currently set (Status defaults to OPEN)
            this._applyAllFilters();
            this._focusQrScanInput();

          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load material reservations. Please try again.");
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
       * Strips leading zeros from a reservation number for display
       * (e.g. "0000367766" -> "367766").
       */
      formatReservationNumber: function (sReservationNumber) {
        return (sReservationNumber || "").replace(/^0+(?=\d)/, "");
      },

      /**
       * Returns the value as-is, or "NA" if it is empty.
       */
      formatOrNA: function (sValue) {
        return sValue || "NA";
      },

      /**
       * Formats a quantity with Indian digit grouping (e.g. 100000 -> 1,00,000),
       * keeping the decimals exactly as received (5.000 -> 5.000).
       */
      formatQty: function (vValue) {
        if (vValue === null || vValue === undefined || vValue === "") {
          return "";
        }
        var sValue = String(vValue).trim();
        var aMatch = /^(-?)(\d+)(\.\d+)?$/.exec(sValue);
        if (!aMatch) {
          return sValue;
        }
        var sInt = aMatch[2];
        var sLast3 = sInt.slice(-3);
        var sRest = sInt.slice(0, -3);
        if (sRest) {
          sInt = sRest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + sLast3;
        }
        return aMatch[1] + sInt + (aMatch[3] || "");
      },

      formatStatusText: function (sStatus) {
        var s = (sStatus || "").toLowerCase();
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : "NA";
      },

      formatStatusState: function (sStatus) {
        switch ((sStatus || "").toUpperCase()) {
          case "ISSUED":
            return "Success";
          case "PARTIAL":
            return "Warning";
          case "OPEN":
            return "Information";
          default:
            return "None";
        }
      },

      formatHouse: function (sHouseId, sHouseDesc) {
        var aParts = [sHouseId, sHouseDesc].filter(Boolean);
        return aParts.length ? aParts.join(" - ") : "NA";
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
       * Combines the created date and time into a single display value,
       * e.g. "27-07-2026 14:32", or "NA" if both are empty.
       */
      formatCreatedDateTime: function (vCreatedDate, sCreatedTime) {
        var sDate = this.formatCreatedDate(vCreatedDate);
        var sTime = this.formatCreatedTime(sCreatedTime);

        if (sDate === "NA" && sTime === "NA") {
          return "NA";
        }
        return (
          sDate.replace(/\./g, "-") +
          " " +
          (sTime === "NA" ? "NA" : sTime.slice(0, 5))
        );
      },

      /**
       * Filters the displayed reservations by reservation number,
       * production order number, or receiving storage location as the
       * user types in the quick search field.
       */
      onSearchReservation: function (oEvent) {
        var sRawQuery = (oEvent.getParameter("newValue") || "").trim();
        this.getView()
          .getModel("appModel")
          .setProperty("/quickSearch", sRawQuery);
        this._applyAllFilters();
      },

      /**
       * Re-applies the current filters (called when "Apply Filters" is
       * pressed).
       */
      onApplyFilters: function () {
        this._applyAllFilters();
      },

      /**
       * Clears the quick search and all column filters, then shows the
       * full reservation list again.
       */
      onClearFilters: function () {
        this.getView().getModel("appModel").setProperty("/quickSearch", "");
        this.getView()
          .getModel("appModel")
          .setProperty("/filterReservationNo", "");
        this.getView().getModel("appModel").setProperty("/filterOrder", "");
        this.getView()
          .getModel("appModel")
          .setProperty("/filterCreatedDate", "");
        this.getView().getModel("appModel").setProperty("/filterIssueLoc", "");
        this.getView()
          .getModel("appModel")
          .setProperty("/filterReceivingLoc", "");
        ["Department", "House", "Material", "Status"].forEach(function (s) {
          this.getView().getModel("appModel").setProperty("/filter" + s, "");
        }, this);

        var oSearchField = this.byId("reservationSearchField");
        if (oSearchField) {
          oSearchField.setValue("");
        }

        this._applyAllFilters();
      },

      /**
       * Converts a DatePicker's "yyyy-MM-dd" value into the "DD.MM.YYYY"
       * format used by formatCreatedDate, so the two can be compared.
       */
      _isoDateToDDMMYYYY: function (sIsoDate) {
        var sMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sIsoDate || "");
        return sMatch ? sMatch[3] + "." + sMatch[2] + "." + sMatch[1] : "";
      },

      /**
       * Filters the displayed reservations by the quick search text
       * (matching reservation number, order, or receiving loc) combined
       * with the individual column filters (reservation no, order,
       * created date, issue loc, receiving loc), and syncs the quick
       * search field's displayed value.
       */
      _applyAllFilters: function () {
        var oAppModel = this.getView().getModel("appModel");
        var sQuickSearch = (
          oAppModel.getProperty("/quickSearch") || ""
        ).toUpperCase();
        var sFilterReservationNo = (
          oAppModel.getProperty("/filterReservationNo") || ""
        ).toUpperCase();
        var sFilterOrder = (
          oAppModel.getProperty("/filterOrder") || ""
        ).toUpperCase();
        var sFilterIssueLoc = (
          oAppModel.getProperty("/filterIssueLoc") || ""
        ).toUpperCase();
        var sFilterReceivingLoc = (
          oAppModel.getProperty("/filterReceivingLoc") || ""
        ).toUpperCase();
        var sFilterCreatedDate = this._isoDateToDDMMYYYY(
          oAppModel.getProperty("/filterCreatedDate"),
        );

        var sFilterDepartment = (
          oAppModel.getProperty("/filterDepartment") || ""
        ).toUpperCase();
        var sFilterHouse = (
          oAppModel.getProperty("/filterHouse") || ""
        ).toUpperCase();
        var sFilterMaterial = (
          oAppModel.getProperty("/filterMaterial") || ""
        ).toUpperCase();
        var sFilterStatus = (
          oAppModel.getProperty("/filterStatus") || ""
        ).toUpperCase();

        var aAll = this._aAllReservations || [];

        var aFiltered = aAll.filter(
          function (oReservation) {
            var bQuickMatch =
              !sQuickSearch ||
              oReservation.reservationNumber.indexOf(sQuickSearch) !== -1 ||
              (oReservation.order || "").toUpperCase().indexOf(sQuickSearch) !==
                -1 ||
              (oReservation.receivingStorgaeLoc || "")
                .toUpperCase()
                .indexOf(sQuickSearch) !== -1;
            if (!bQuickMatch) {
              return false;
            }

            if (
              sFilterReservationNo &&
              oReservation.reservationNumber.indexOf(sFilterReservationNo) ===
                -1
            ) {
              return false;
            }
            if (
              sFilterOrder &&
              (oReservation.order || "").toUpperCase().indexOf(sFilterOrder) ===
                -1
            ) {
              return false;
            }
            if (
              sFilterIssueLoc &&
              (oReservation.issueStorgaeLoc || "")
                .toUpperCase()
                .indexOf(sFilterIssueLoc) === -1
            ) {
              return false;
            }
            if (
              sFilterReceivingLoc &&
              (oReservation.receivingStorgaeLoc || "")
                .toUpperCase()
                .indexOf(sFilterReceivingLoc) === -1
            ) {
              return false;
            }
            if (
              sFilterCreatedDate &&
              this.formatCreatedDate(oReservation.createdDate) !==
                sFilterCreatedDate
            ) {
              return false;
            }
            if (
              sFilterDepartment &&
              (oReservation.department || "")
                .toUpperCase()
                .indexOf(sFilterDepartment) === -1
            ) {
              return false;
            }
            if (
              sFilterHouse &&
              (oReservation.houseId || "").toUpperCase().indexOf(sFilterHouse) ===
                -1 &&
              (oReservation.houseDesc || "")
                .toUpperCase()
                .indexOf(sFilterHouse) === -1
            ) {
              return false;
            }
            if (
              sFilterStatus &&
              (oReservation.resStatus || "")
                .toUpperCase()
                .indexOf(sFilterStatus) === -1
            ) {
              return false;
            }
            if (
              sFilterMaterial &&
              !(oReservation.items || []).some(function (oItem) {
                return (
                  String(oItem.material || "")
                    .toUpperCase()
                    .indexOf(sFilterMaterial) !== -1
                );
              })
            ) {
              return false;
            }

            return true;
          }.bind(this),
        );

        var sSearchQueryDisplay =
          sQuickSearch ||
          sFilterReservationNo ||
          sFilterOrder ||
          sFilterIssueLoc ||
          sFilterReceivingLoc ||
          sFilterDepartment ||
          sFilterHouse ||
          sFilterMaterial ||
          sFilterStatus ||
          sFilterCreatedDate;

        var aActiveFilters = [];
        if (sQuickSearch) {
          aActiveFilters.push("Search: " + sQuickSearch);
        }
        if (sFilterReservationNo) {
          aActiveFilters.push("Reservation No: " + sFilterReservationNo);
        }
        if (sFilterOrder) {
          aActiveFilters.push("Order: " + sFilterOrder);
        }
        if (sFilterCreatedDate) {
          aActiveFilters.push("Created Date: " + sFilterCreatedDate);
        }
        if (sFilterIssueLoc) {
          aActiveFilters.push("Issue Loc: " + sFilterIssueLoc);
        }
        if (sFilterReceivingLoc) {
          aActiveFilters.push("Receiving Loc: " + sFilterReceivingLoc);
        }
        if (sFilterDepartment) {
          aActiveFilters.push("Department: " + sFilterDepartment);
        }
        if (sFilterHouse) {
          aActiveFilters.push("House: " + sFilterHouse);
        }
        if (sFilterMaterial) {
          aActiveFilters.push("Material: " + sFilterMaterial);
        }
        if (sFilterStatus) {
          aActiveFilters.push("Status: " + sFilterStatus);
        }

        var oModel = this.getView().getModel("materialsModel");
        oModel.setProperty("/searchQuery", sSearchQueryDisplay);
        oModel.setProperty("/reservations", aFiltered);
        oModel.setProperty("/hasActiveFilters", aActiveFilters.length > 0);
        oModel.setProperty(
          "/activeFiltersText",
          "Active Filters: " + aActiveFilters.join("  |  "),
        );

        var oSearchField = this.byId("reservationSearchField");
        if (oSearchField) {
          oSearchField.setValue(oAppModel.getProperty("/quickSearch"));
        }

        this._collapseAllPanels();
      },

      /**
       * Collapses every reservation panel. Panels can be reused by the list
       * binding when the data changes, so their old expanded state is reset.
       */
      _collapseAllPanels: function () {
        setTimeout(
          function () {
            this.getView()
              .findAggregatedObjects(true, function (oControl) {
                return (
                  oControl.isA("sap.m.Panel") &&
                  oControl.hasStyleClass("storagePanel")
                );
              })
              .forEach(function (oPanel) {
                oPanel.setExpanded(false);
              });
          }.bind(this),
          0,
        );
      },

      // ── Value help (F4): GET /api/f4/reservation_list/<helpId>?empid=&sesid=&plant= ──
      _loadF4: function (sHelpId, oExtraParams) {
        var oCookies = this._parseCookies();
        return $.ajax({
          url:
            Base_url +
            "/api/f4/reservation_list/" +
            sHelpId +
            "?" +
            $.param(Object.assign({
              empid: oCookies["employeeId"],
              sesid: oCookies["sessionId"],
              plant: oCookies["plant"],
            }, oExtraParams)),
          method: "GET",
          headers: ngrokHeaders,
          dataType: "json",
        });
      },

      _openValueHelp: function (sTitle, sHelpId, sTargetProperty) {
        var that = this;
        sapValueHelp({
          view: this.getView(),
          title: sTitle,
          request: function (oParams) {
            return that._loadF4(sHelpId, Object.assign({}, {}, oParams));
          },
          onSelect: function (oItem) {
            that.getView().getModel("appModel").setProperty(sTargetProperty, oItem.key);
          },
        });
      },

      onValueHelpReservationNo: function () {
        this._openValueHelp(
          "Reservation No",
          "reservations",
          "/filterReservationNo",
        );
      },

      onValueHelpOrder: function () {
        this._openValueHelp(
          "Order",
          "orders_with_reservations",
          "/filterOrder",
        );
      },

      onValueHelpIssueLoc: function () {
        this._openValueHelp(
          "Issue Loc",
          "issue_stores",
          "/filterIssueLoc",
        );
      },

      onValueHelpReceivingLoc: function () {
        this._openValueHelp(
          "Receiving Loc",
          "storage_locations",
          "/filterReceivingLoc",
        );
      },

      // ── Export displayed (filtered) reservations to Excel ──
      onExportExcel: function () {
        var aReservations =
          this.getView().getModel("materialsModel").getProperty("/reservations") ||
          [];
        if (!aReservations.length) {
          MessageToast.show("No data to export.");
          return;
        }

        var that = this;
        var fnNum = function (v) {
          var n = parseFloat(v);
          return isNaN(n) ? null : n;
        };

        // One row per item, with the reservation header repeated
        var aRows = [];
        aReservations.forEach(function (oRes) {
          var oHeader = {
            reservationNo: that.formatReservationNumber(oRes.reservationNumber),
            order: oRes.order,
            status: that.formatStatusText(oRes.resStatus),
            createdOn: that.formatCreatedDateTime(
              oRes.createdDate,
              oRes.createdTime,
            ),
            createdBy: oRes.createdBy,
            employeeId: oRes.employeeId,
            house: that.formatHouse(oRes.houseId, oRes.houseDesc),
            department: oRes.department,
            issueLoc: oRes.issueStorgaeLoc,
            receivingLoc: oRes.receivingStorgaeLoc,
          };
          var aItems = oRes.items && oRes.items.length ? oRes.items : [{}];
          aItems.forEach(function (oItem) {
            aRows.push(
              Object.assign({}, oHeader, {
                item: oItem.reservationItemNo,
                material: oItem.material,
                materialDesc: oItem.materialDesc,
                stockSf: fnNum(oItem.stockSf),
                stockSrc: fnNum(oItem.stockSrc),
                stockPlant: fnNum(oItem.stockPlant),
                requirementQty: fnNum(oItem.requirementQty),
                withdrawalQty: fnNum(oItem.withdrawalQty),
                pendingQty: fnNum(oItem.pendingQty),
                units: oItem.units,
              }),
            );
          });
        });

        var fnText = function (sLabel, sProperty) {
          return { label: sLabel, property: sProperty, type: "String" };
        };
        var fnNumber = function (sLabel, sProperty) {
          return {
            label: sLabel,
            property: sProperty,
            type: "Number",
            scale: 3,
          };
        };
        var aColumns = [
          fnText("Reservation No", "reservationNo"),
          fnText("Order", "order"),
          fnText("Status", "status"),
          fnText("Created On", "createdOn"),
          fnText("Created By", "createdBy"),
          fnText("Employee ID", "employeeId"),
          fnText("House", "house"),
          fnText("Department", "department"),
          fnText("Issue Loc", "issueLoc"),
          fnText("Receiving Loc", "receivingLoc"),
          fnText("Item", "item"),
          fnText("Material", "material"),
          fnText("Description", "materialDesc"),
          fnNumber("Stock (Shop Floor)", "stockSf"),
          fnNumber("Stock (Source)", "stockSrc"),
          fnNumber("Stock (Plant)", "stockPlant"),
          fnNumber("Required Qty", "requirementQty"),
          fnNumber("Issued Qty", "withdrawalQty"),
          fnNumber("Pending Qty", "pendingQty"),
          fnText("UoM", "units"),
        ];

        var d = new Date();
        var p = function (n) {
          return String(n).padStart(2, "0");
        };
        var sFileName =
          "ReservationList_" +
          d.getFullYear() +
          p(d.getMonth() + 1) +
          p(d.getDate()) +
          "_" +
          p(d.getHours()) +
          p(d.getMinutes()) +
          ".xlsx";

        sap.ui.require(
          ["sap/ui/export/Spreadsheet"],
          function (Spreadsheet) {
            var oSheet = new Spreadsheet({
              workbook: { columns: aColumns, context: { sheetName: "Reservations" } },
              dataSource: aRows,
              fileName: sFileName,
            });
            oSheet
              .build()
              .catch(function () {
                MessageBox.error("Excel export failed.");
              })
              .finally(function () {
                oSheet.destroy();
              });
          },
          function () {
            MessageBox.error("Excel export library could not be loaded.");
          },
        );
      },

      // ── QR scan input (physical scanner types the code and sends Enter) ──

      _focusQrScanInput: function () {
        setTimeout(
          function () {
            var oInput = this.byId("qrScanInput");
            if (oInput) {
              oInput.focus();
            }
          }.bind(this),
          0,
        );
      },

      /**
       * Parses scanned text of the form "Label-Value, Label-Value, ..."
       * (separators , ; | or new line; "-", ":" or "=" between label and value)
       * into { filterProperty: value }. Returns null when invalid.
       */
      _parseQrScan: function (sText) {
        var mLabelToFilter = {
          "reservation no": "/filterReservationNo",
          reservation: "/filterReservationNo",
          "res no": "/filterReservationNo",
          "reservation number": "/filterReservationNo",
          order: "/filterOrder",
          "order no": "/filterOrder",
          "production order": "/filterOrder",
          "issue loc": "/filterIssueLoc",
          "issue storage loc": "/filterIssueLoc",
          "receiving loc": "/filterReceivingLoc",
          "receiving storage loc": "/filterReceivingLoc",
          department: "/filterDepartment",
          dept: "/filterDepartment",
          house: "/filterHouse",
          "house id": "/filterHouse",
          material: "/filterMaterial",
          status: "/filterStatus",
          "created date": "/filterCreatedDate",
          "created on": "/filterCreatedDate",
        };
        var mResult = {};
        var aParts = String(sText || "")
          .split(/[,;|\r\n]+/)
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean);

        for (var i = 0; i < aParts.length; i++) {
          var aMatch = /^([A-Za-z ]+?)\s*[-:=]\s*(.+)$/.exec(aParts[i]);
          if (!aMatch) {
            return null;
          }
          var sProperty = mLabelToFilter[aMatch[1].trim().toLowerCase()];
          if (!sProperty) {
            return null;
          }
          var sValue = aMatch[2].trim();
          if (sProperty === "/filterReservationNo") {
            if (!/^\d+$/.test(sValue)) {
              return null;
            }
          } else if (sProperty === "/filterCreatedDate") {
            var aDate =
              /^(\d{2})[.\/](\d{2})[.\/](\d{4})$/.exec(sValue) ||
              /^(\d{4})-(\d{2})-(\d{2})$/.exec(sValue);
            if (!aDate) {
              return null;
            }
            sValue =
              aDate[1].length === 4
                ? sValue
                : aDate[3] + "-" + aDate[2] + "-" + aDate[1];
          }
          mResult[sProperty] = sValue;
        }

        // Reservation No is required
        return mResult["/filterReservationNo"] ? mResult : null;
      },

      onQrScanSubmit: function (oEvent) {
        var oInput = oEvent.getSource();
        var sScanned = (oInput.getValue() || "").trim();
        oInput.setValue("");
        if (!sScanned) {
          this._focusQrScanInput();
          return;
        }

        var mParsed = this._parseQrScan(sScanned);
        if (!mParsed) {
          MessageBox.error(
            "Invalid QR scanned. Expected e.g. \"Reservation No-368126\".",
            { onClose: this._focusQrScanInput.bind(this) },
          );
          return;
        }

        // A scan replaces all current filters (incl. the default Status = OPEN)
        var oAppModel = this.getView().getModel("appModel");
        [
          "/quickSearch",
          "/filterReservationNo",
          "/filterOrder",
          "/filterCreatedDate",
          "/filterIssueLoc",
          "/filterReceivingLoc",
          "/filterDepartment",
          "/filterHouse",
          "/filterMaterial",
          "/filterStatus",
        ].forEach(function (sPath) {
          oAppModel.setProperty(sPath, "");
        });
        Object.keys(mParsed).forEach(function (sPath) {
          oAppModel.setProperty(sPath, mParsed[sPath]);
        });

        this._applyAllFilters();
        this._focusQrScanInput();
      },

      onValueHelpDepartment: function () {
        this._openValueHelp("Department", "departments", "/filterDepartment");
      },

      onValueHelpHouse: function () {
        this._openValueHelp("House", "houses", "/filterHouse");
      },

      onValueHelpMaterial: function () {
        this._openValueHelp("Material", "materials", "/filterMaterial");
      },

      onValueHelpStatus: function () {
        this._openValueHelp("Status", "reservation_statuses", "/filterStatus");
      },

      /**
       * Opens a popup with a live camera feed and starts an html5-qrcode
       * scanner inside it. Decoded results are logged to the console.
       */
      onOpenScanner: function () {
        var that = this;
        var oDialog;

        oDialog = new Dialog({
          title: "Scan Barcode",
          contentWidth: "30rem",
          resizable: false,
          draggable: false,
          content: [
            new HTML({
              content:
                "<div id='barcodeScannerRegion' style='width:100%;'></div>",
            }),
          ],
          endButton: new Button({
            text: "Close",
            type: "Reject",
            press: function () {
              oDialog.close();
            },
          }),
          afterOpen: function () {
            that._startScanner(oDialog);
          },
          afterClose: function () {
            that._stopScanner();
            oDialog.destroy();
          },
        });

        oDialog.open();
      },

      /**
       * Extracts the reservation number from a scanned string in the
       * expected "Reservation No-368126" format, or "" if it doesn't
       * match that format.
       */
      _extractReservationNumber: function (sDecodedText) {
        var sMatch = /^Reservation No-(\d+)$/i.exec(
          (sDecodedText || "").trim(),
        );
        return sMatch ? sMatch[1] : "";
      },

      /**
       * Starts the html5-qrcode scanner in the #barcodeScannerRegion div.
       * On a successful scan, logs the decoded text to the console and
       * applies the scanned reservation number to the search field, or
       * shows an error if the scanned QR isn't in the expected format.
       */
      _startScanner: function (oDialog) {
        var that = this;
        this._bScanHandled = false;

        this._oHtml5QrCode = new Html5Qrcode("barcodeScannerRegion");
        this._oHtml5QrCode
          .start(
            { facingMode: "environment" },
            { fps: 10, qrbox: 250 },
            function (sDecodedText) {
              if (that._bScanHandled) {
                return;
              }

              console.log("Scanned result:", sDecodedText);

              var sReservationNumber =
                that._extractReservationNumber(sDecodedText);

              if (!sReservationNumber) {
                that._bScanHandled = true;
                MessageBox.error("Invalid QR scanned");
                oDialog.close();
                return;
              }

              that._bScanHandled = true;
              that
                .getView()
                .getModel("appModel")
                .setProperty("/filterReservationNo", sReservationNumber);
              that._applyAllFilters();
              oDialog.close();
            },
            function () {
              // ignore per-frame decode failures
            },
          )
          .catch(function (oError) {
            MessageBox.error("Could not start the camera: " + oError);
          });
      },

      /**
       * Stops and releases the html5-qrcode scanner, if running.
       */
      _stopScanner: function () {
        if (this._oHtml5QrCode) {
          this._oHtml5QrCode
            .stop()
            .then(
              function () {
                this._oHtml5QrCode.clear();
                this._oHtml5QrCode = null;
              }.bind(this),
            )
            .catch(
              function () {
                this._oHtml5QrCode = null;
              }.bind(this),
            );
        }
      },

      /**
       * Shows the reservation details for the panel the button was
       * pressed in.
       */
      onShowReservationDetails: function (oEvent) {
        var oReservation = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        window.open(
          Reservation_Details_Url +
            "?reservation=" +
            encodeURIComponent(oReservation.reservationNumber),
          "_blank",
        );
      },

      /**
       * Opens the requisition slip app in a new tab for the reservation
       * the panel button was pressed in.
       */
      onPrintReservationSlip: function (oEvent) {
        var oReservation = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        var sReservationNumber = this.formatReservationNumber(
          oReservation.reservationNumber,
        );

        window.open(
          Requisition_Slip_Url +
            "?doctype=requisition&reservationNumber=" +
            encodeURIComponent(sReservationNumber),
          "_blank",
        );
      },

      /**
       * Issues material for the reservation the button was pressed in.
       */
      onIssueMaterial: function (oEvent) {
        var oReservation = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        window.open(
          Material_Issue_Url +
            "?reservation=" +
            encodeURIComponent(oReservation.reservationNumber),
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
        var bAuthorized = aAppIds.indexOf("reservation_list") !== -1;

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
       * Returns the value of a URL query parameter by name, or "" if absent.
       */
      _getQueryParam: function (sName) {
        var sSearch =
          window.location.search || window.location.hash.split("?")[1] || "";
        var oParams = new URLSearchParams(sSearch);
        return oParams.get(sName) || "";
      },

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
