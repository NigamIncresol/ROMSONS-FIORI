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

    //Localhost URLs
    const Login_Url = "http://localhost:9000/index.html";
    const Print_Receiving_Slip_Url = "http://localhost:9011/index.html";

    //Internal URLs(61)
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";
    // const Print_Receiving_Slip_Url =
    //   "https://romsonsfiori.incresol.com/DocumentCenter/index.html";

    // Production URLs(136)
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";
    // const Print_Receiving_Slip_Url =
    //   "https://webapps.romsons.com/DocumentCenter/index.html";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "receipt_list",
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

    return Controller.extend("confirmationlist.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "confirmationlist/images/logoNew.svg",
            );
            this.byId("logoImage").setSrc(sImageUrl);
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
            confirmations: [],
          }),
          "confirmationsModel",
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
              this._focusQrScanInput();
              this._loadConfirmationList();
            }
          }.bind(this),
          300,
        );
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      _loadConfirmationList: function () {
        var oCookies = this._parseCookies();
        var sEmployeeId = oCookies["employeeId"];
        var sPlant = oCookies["plant"];
        var sSessionId = oCookies["sessionId"];

        var sUrl =
          Base_url +
          "/api/materials/getConfirmationList/" +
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
            console.log("🟢 Confirmation List response:", oResponse);

            var aHeaders =
              oResponse.results || oResponse.result || oResponse || [];

            var aConfirmations = aHeaders.map(function (oHeader) {
              var aItems = (
                (oHeader.npToItem && oHeader.npToItem.results) ||
                []
              ).map(function (oItem) {
                var bReversed = oItem.IsReversed === "X";
                return Object.assign({}, oItem, {
                  isReversed: bReversed,
                  reversalDoc: bReversed ? oItem.RevMblnr || "" : "",
                  reversalYear:
                    bReversed && oItem.RevMjahr && oItem.RevMjahr !== "0000"
                      ? oItem.RevMjahr
                      : "",
                });
              });
              aItems.sort(function (a, b) {
                return (
                  parseInt(a.materialDocItem, 10) -
                  parseInt(b.materialDocItem, 10)
                );
              });
              return {
                issueDocument: oHeader.issueDocument || "",
                issueDocumentYear: oHeader.issueDocumentYear || "",
                order: oHeader.order || "",
                materialDoc: oHeader.materialDoc || "",
                materialDocYear: oHeader.materialDocYear || "",
                reservationNumber: oHeader.reservationNumber || "",
                issueSloc: oHeader.issueSloc || "",
                receiveSloc: oHeader.receiveSloc || "",
                department: oHeader.Department ? oHeader.Department + " - " + ((oHeader.DepartmentDesc || oHeader.departmentDesc || "").trim() || "NA") : "",
                houseId: oHeader.HouseId || "",
                houseDesc: oHeader.HouseDesc || "",
                plant: oHeader.plant || "",
                createdBy: oHeader.createdBy || "",
                createdDate: oHeader.createdDate || "",
                createdTime: oHeader.createdTime || "",
                employeeId: oHeader.employeeId || "",
                items: aItems,
                allReversed:
                  aItems.length > 0 &&
                  aItems.every(function (oItem) {
                    return oItem.isReversed;
                  }),
                expanded: false,
              };
            }, this);

            this._aAllConfirmations = aConfirmations;

            this.getView().setModel(
              new JSONModel({
                confirmations: aConfirmations,
              }),
              "confirmationsModel",
            );

            this._applyUrlMaterialDocFilter();
          }.bind(this),
          error: function (jqXHR, sTextStatus, sErrorThrown) {
            console.log(
              "🔴 Confirmation List request failed:",
              sTextStatus,
              sErrorThrown,
            );
            sapShowError(jqXHR, "Could not load confirmation list. Please try again.");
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
       * Strips leading zeros from a document/reservation number for display
       * (e.g. "0000367766" -> "367766").
       */
      formatIssueNumber: function (sNumber) {
        return (sNumber || "").replace(/^0+(?=\d)/, "");
      },

      /**
       * Returns the value as-is, or "NA" if it is empty.
       */
      formatOrNA: function (sValue) {
        return sValue || "NA";
      },

      /**
       * Formats a quantity with Indian digit grouping (100000 -> 1,00,000),
       * keeping any decimal digits exactly as received (e.g. "6.000").
       */
      formatQuantity: function (vQuantity) {
        if (vQuantity === null || vQuantity === undefined || vQuantity === "") {
          return "";
        }
        var aParts = String(vQuantity).trim().split(".");
        var sInt = aParts[0];
        var sSign = "";
        if (sInt.charAt(0) === "-") {
          sSign = "-";
          sInt = sInt.substring(1);
        }
        if (!/^\d+$/.test(sInt)) {
          return String(vQuantity);
        }
        var sLast3 = sInt.slice(-3);
        var sRest = sInt.slice(0, -3);
        if (sRest) {
          sRest = sRest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
          sInt = sRest + "," + sLast3;
        }
        return sSign + sInt + (aParts.length > 1 ? "." + aParts[1] : "");
      },

      formatHouse: function (sHouseId, sHouseDesc) {
        return [sHouseId, sHouseDesc].filter(Boolean).join(" - ") || "NA";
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
       * "DD.MM.YYYY HH:MM:SS" display value, or "NA" if both are missing.
       */
      formatCreatedDateTime: function (vCreatedDate, sCreatedTime) {
        var sDate = this.formatCreatedDate(vCreatedDate);
        var sTime = this.formatCreatedTime(sCreatedTime);

        if (sDate === "NA" && sTime === "NA") {
          return "NA";
        }
        return sDate + " " + sTime;
      },

      /**
       * Filters the displayed confirmations by material document, order, or
       * reservation number as the user types in the search field. Typing in
       * the global search clears any active field filters, since the two
       * are mutually exclusive ways of narrowing the list.
       */
      onSearchConfirmation: function (oEvent) {
        var sRawQuery = (oEvent.getParameter("newValue") || "").trim();
        if (sRawQuery) {
          this._clearFilterFields();
        }
        this._applySearch(sRawQuery);
      },

      /**
       * Filters the confirmations model by the given raw query string,
       * shared by both the live search field and the barcode scanner.
       */
      _applySearch: function (sRawQuery) {
        var sQuery = (sRawQuery || "").toUpperCase();
        var aAll = this._aAllConfirmations || [];

        var aFiltered = sQuery
          ? aAll.filter(function (oConfirmation) {
              return (
                (oConfirmation.materialDoc || "")
                  .toUpperCase()
                  .indexOf(sQuery) !== -1 ||
                (oConfirmation.order || "").toUpperCase().indexOf(sQuery) !==
                  -1 ||
                (oConfirmation.reservationNumber || "")
                  .toUpperCase()
                  .indexOf(sQuery) !== -1
              );
            })
          : aAll;

        var oModel = this.getView().getModel("confirmationsModel");
        oModel.setProperty("/searchQuery", sRawQuery);
        oModel.setProperty("/confirmations", aFiltered);
        oModel.setProperty("/activeFiltersText", "");
      },

      // ─────────────────────────────────────────────────────────────
      // VALUE HELP (F4): GET /api/f4/receipt_list/<helpId>?empid=&sesid=&plant=
      // ─────────────────────────────────────────────────────────────

      _loadF4: function (sHelpId, oExtraParams) {
        var oCookies = this._parseCookies();
        return $.ajax({
          url:
            Base_url +
            "/api/f4/receipt_list/" +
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

      _openValueHelp: function (sTitle, sHelpId, sInputId) {
        var that = this;
        sapValueHelp({
          view: this.getView(),
          title: sTitle,
          request: function (oParams) {
            return that._loadF4(sHelpId, Object.assign({}, {}, oParams));
          },
          onSelect: function (oItem) {
            that.byId(sInputId).setValue(oItem.key);
          },
        });
      },

      onValueHelpMaterialDoc: function () {
        this._openValueHelp(
          "Material Doc",
          "receipt_docs",
          "filterMaterialDoc",
        );
      },

      onValueHelpMaterialDocYear: function () {
        this._openValueHelp(
          "Doc Year",
          "receipt_doc_years",
          "filterMaterialDocYear",
        );
      },

      onValueHelpOrder: function () {
        this._openValueHelp("Order", "orders_with_receipts", "filterOrder");
      },

      onValueHelpReservation: function () {
        this._openValueHelp(
          "Reservation No",
          "reservations_received",
          "filterReservationNumber",
        );
      },

      onValueHelpReceiveSloc: function () {
        this._openValueHelp(
          "Receiving Loc",
          "storage_locations",
          "filterReceiveSloc",
        );
      },

      // ── Export displayed (filtered) confirmations to Excel ──
      onExportExcel: function () {
        var aConfirmations =
          this.getView()
            .getModel("confirmationsModel")
            .getProperty("/confirmations") || [];
        if (!aConfirmations.length) {
          MessageToast.show("No data to export.");
          return;
        }

        var that = this;
        var fnNum = function (v) {
          var n = parseFloat(v);
          return isNaN(n) ? null : n;
        };

        // One row per item, with the confirmation header repeated
        var aRows = [];
        aConfirmations.forEach(function (oConf) {
          var oHeader = {
            materialDoc: oConf.materialDoc,
            materialDocYear: oConf.materialDocYear,
            order: that.formatOrNA(oConf.order),
            reservationNo: that.formatIssueNumber(oConf.reservationNumber),
            issueDoc: that.formatIssueNumber(oConf.issueDocument),
            issueDocYear: that.formatOrNA(oConf.issueDocumentYear),
            issueLoc: that.formatOrNA(oConf.issueSloc),
            receiveLoc: that.formatOrNA(oConf.receiveSloc),
            department: that.formatOrNA(oConf.department),
            house: that.formatHouse(oConf.houseId, oConf.houseDesc),
            plant: that.formatOrNA(oConf.plant),
            employeeId: that.formatOrNA(oConf.employeeId),
            createdBy: that.formatOrNA(oConf.createdBy),
            createdOn: that.formatCreatedDateTime(
              oConf.createdDate,
              oConf.createdTime,
            ),
          };
          var aItems = oConf.items && oConf.items.length ? oConf.items : [{}];
          aItems.forEach(function (oItem) {
            aRows.push(
              Object.assign({}, oHeader, {
                item: oItem.materialDocItem,
                material: oItem.material,
                materialDesc: oItem.materialDesc,
                batch: oItem.batch,
                quantity: fnNum(oItem.quantity),
                unit: oItem.unit,
                reversed: oItem.isReversed ? "Yes" : "No",
                reversalDoc: oItem.reversalDoc,
                reversalYear: oItem.reversalYear,
              }),
            );
          });
        });

        var fnText = function (sLabel, sProperty) {
          return { label: sLabel, property: sProperty, type: "String" };
        };
        var aColumns = [
          fnText("Material Doc", "materialDoc"),
          fnText("Doc Year", "materialDocYear"),
          fnText("Order", "order"),
          fnText("Reservation No", "reservationNo"),
          fnText("Issue Doc", "issueDoc"),
          fnText("Issue Doc Year", "issueDocYear"),
          fnText("Issue Loc", "issueLoc"),
          fnText("Receiving Loc", "receiveLoc"),
          fnText("Department", "department"),
          fnText("House", "house"),
          fnText("Plant", "plant"),
          fnText("Employee ID", "employeeId"),
          fnText("Created By", "createdBy"),
          fnText("Created Date Time", "createdOn"),
          fnText("Item", "item"),
          fnText("Material", "material"),
          fnText("Description", "materialDesc"),
          fnText("Batch", "batch"),
          {
            label: "Quantity",
            property: "quantity",
            type: "Number",
            scale: 3,
          },
          fnText("UoM", "unit"),
          fnText("Reversed", "reversed"),
          fnText("Reversal Doc", "reversalDoc"),
          fnText("Reversal Year", "reversalYear"),
        ];

        var d = new Date();
        var p = function (n) {
          return String(n).padStart(2, "0");
        };
        var sFileName =
          "ConfirmationList_" +
          p(d.getDate()) +
          "-" +
          p(d.getMonth() + 1) +
          "-" +
          d.getFullYear() +
          " " +
          p(d.getHours()) +
          "-" +
          p(d.getMinutes()) +
          ".xlsx";

        sap.ui.require(
          ["sap/ui/export/Spreadsheet"],
          function (Spreadsheet) {
            var oSheet = new Spreadsheet({
              workbook: {
                columns: aColumns,
                context: { sheetName: "Confirmations" },
              },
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

      onValueHelpDepartment: function () {
        this._openValueHelp("Department", "departments", "filterDepartment");
      },

      onValueHelpHouse: function () {
        this._openValueHelp("House", "houses", "filterHouse");
      },

      onValueHelpIssueSloc: function () {
        this._openValueHelp("Issue Loc", "storage_locations", "filterIssueSloc");
      },

      // ─────────────────────────────────────────────────────────────
      // FIELD FILTERS
      // ─────────────────────────────────────────────────────────────

      /**
       * Applies the dedicated field filters (Material Doc, Doc Year, Order,
       * Reservation No, Created Date, Receiving Loc), combined with AND
       * logic. Using these clears/overrides the global search box, since
       * the two are mutually exclusive ways of narrowing the list.
       */
      onApplyFilters: function () {
        var oSearchField = this.byId("confirmationSearchField");
        if (oSearchField) {
          oSearchField.setValue("");
        }

        var sMaterialDoc = this.byId("filterMaterialDoc").getValue().trim();
        var sMaterialDocYear = this.byId("filterMaterialDocYear")
          .getValue()
          .trim();
        var sOrder = this.byId("filterOrder").getValue().trim();
        var sReservationNumber = this.byId("filterReservationNumber")
          .getValue()
          .trim();
        var oCreatedDate = this.byId("filterCreatedDate").getDateValue();
        var sCreatedDateText = this.byId("filterCreatedDate").getValue().trim();
        var sReceiveSloc = this.byId("filterReceiveSloc").getValue().trim();
        var sDepartment = this.byId("filterDepartment").getValue().trim();
        var sHouse = this.byId("filterHouse").getValue().trim();
        var sIssueSloc = this.byId("filterIssueSloc").getValue().trim();

        var aAll = this._aAllConfirmations || [];
        var that = this;

        var aFiltered = aAll.filter(function (oConfirmation) {
          return (
            that._fieldContains(oConfirmation.materialDoc, sMaterialDoc) &&
            that._fieldContains(
              oConfirmation.materialDocYear,
              sMaterialDocYear,
            ) &&
            that._fieldContains(oConfirmation.order, sOrder) &&
            that._fieldContains(
              oConfirmation.reservationNumber,
              sReservationNumber,
            ) &&
            that._fieldContains(oConfirmation.receiveSloc, sReceiveSloc) &&
            that._fieldContains(oConfirmation.issueSloc, sIssueSloc) &&
            that._fieldContains(oConfirmation.department, sDepartment) &&
            that._fieldContains(oConfirmation.houseId, sHouse) &&
            that._createdDateMatches(oConfirmation.createdDate, oCreatedDate)
          );
        });

        // All panels start collapsed after a filter is applied
        aAll.forEach(function (oConfirmation) {
          oConfirmation.expanded = false;
        });

        var aActiveFilters = [];
        if (sMaterialDoc) {
          aActiveFilters.push("Material Doc: " + sMaterialDoc);
        }
        if (sMaterialDocYear) {
          aActiveFilters.push("Doc Year: " + sMaterialDocYear);
        }
        if (sOrder) {
          aActiveFilters.push("Order: " + sOrder);
        }
        if (sReservationNumber) {
          aActiveFilters.push("Reservation No: " + sReservationNumber);
        }
        if (sCreatedDateText) {
          aActiveFilters.push("Created Date: " + sCreatedDateText);
        }
        if (sReceiveSloc) {
          aActiveFilters.push("Receiving Loc: " + sReceiveSloc);
        }
        if (sIssueSloc) {
          aActiveFilters.push("Issue Loc: " + sIssueSloc);
        }
        if (sDepartment) {
          aActiveFilters.push("Department: " + sDepartment);
        }
        if (sHouse) {
          aActiveFilters.push("House: " + sHouse);
        }

        var sActiveFiltersText = aActiveFilters.length
          ? "Filters applied - " +
            aActiveFilters.join(" | ") +
            " (" +
            aFiltered.length +
            " result" +
            (aFiltered.length === 1 ? "" : "s") +
            ")"
          : "";

        var oModel = this.getView().getModel("confirmationsModel");
        oModel.setProperty("/searchQuery", "filtered");
        oModel.setProperty("/confirmations", aFiltered);
        oModel.setProperty("/activeFiltersText", sActiveFiltersText);
      },

      /**
       * Clears all field filters and restores the full confirmations list.
       */
      onClearFilters: function () {
        this._clearFilterFields();

        var oModel = this.getView().getModel("confirmationsModel");
        oModel.setProperty("/searchQuery", "");
        oModel.setProperty("/confirmations", this._aAllConfirmations || []);
        oModel.setProperty("/activeFiltersText", "");
      },

      _clearFilterFields: function () {
        this.byId("filterMaterialDoc").setValue("");
        this.byId("filterMaterialDocYear").setValue("");
        this.byId("filterOrder").setValue("");
        this.byId("filterReservationNumber").setValue("");
        this.byId("filterCreatedDate").setValue("");
        this.byId("filterReceiveSloc").setValue("");
        this.byId("filterIssueSloc").setValue("");
        this.byId("filterDepartment").setValue("");
        this.byId("filterHouse").setValue("");
      },

      /**
       * Case-insensitive substring match; an empty filter value always
       * matches (i.e. that field is not being filtered on).
       */
      _fieldContains: function (vFieldValue, sFilterValue) {
        if (!sFilterValue) {
          return true;
        }
        return (
          (vFieldValue || "")
            .toString()
            .toUpperCase()
            .indexOf(sFilterValue.toUpperCase()) !== -1
        );
      },

      /**
       * Compares an OData date value (e.g. "/Date(1700000000000)/") against
       * a filter Date, matching on calendar day. No filter date always
       * matches.
       */
      _createdDateMatches: function (vCreatedDate, oFilterDate) {
        if (!oFilterDate) {
          return true;
        }
        if (!vCreatedDate) {
          return false;
        }

        var sMatch = /\/Date\((\d+)\)\//.exec(vCreatedDate);
        var oDate = sMatch
          ? new Date(parseInt(sMatch[1], 10))
          : new Date(vCreatedDate);

        if (isNaN(oDate.getTime())) {
          return false;
        }

        return (
          oDate.getFullYear() === oFilterDate.getFullYear() &&
          oDate.getMonth() === oFilterDate.getMonth() &&
          oDate.getDate() === oFilterDate.getDate()
        );
      },

      /**
       * If the app URL was opened with materialDoc/materialDocYear query
       * params (e.g. "?materialDoc=4904980162&materialDocYear=2026"),
       * auto-filters the list to that exact confirmation via the Material
       * Doc/Doc Year filter fields.
       */
      _applyUrlMaterialDocFilter: function () {
        var oUrlParams = new URLSearchParams(window.location.search);
        var sMaterialDoc = oUrlParams.get("materialDoc");
        var sMaterialDocYear = oUrlParams.get("materialDocYear");

        if (!sMaterialDoc) {
          return;
        }

        this._applyMaterialDocFilterFields(sMaterialDoc, sMaterialDocYear);
      },

      /**
       * Sets the Material Doc/Doc Year filter fields, clears the global
       * search and other filter fields, expands the matched panel(s), and
       * applies the filter.
       */
      _applyMaterialDocFilterFields: function (sMaterialDoc, sMaterialDocYear) {
        var oSearchField = this.byId("confirmationSearchField");
        if (oSearchField) {
          oSearchField.setValue("");
        }

        this._clearFilterFields();
        this.byId("filterMaterialDoc").setValue(sMaterialDoc || "");
        this.byId("filterMaterialDocYear").setValue(sMaterialDocYear || "");

        this.onApplyFilters();
      },

      // ─────────────────────────────────────────────────────────────
      // BARCODE SCANNER
      // ─────────────────────────────────────────────────────────────

      /**
       * Opens a camera dialog using html5-qrcode (loaded from CDN in
       * index.html) to scan a barcode off a receipt slip. On a successful
       * decode, extracts the reservation number (e.g. "Reservation No-368126"
       * -> "368126"), applies it to the search field/filter, and closes
       * the scanner.
       */
      onScanReceiptSlip: function () {
        var that = this;
        var sRegionId = "scannerRegion";

        var oDialog = new Dialog({
          title: "Scan Receiving Slip",
          contentWidth: "28rem",
          resizable: false,
          draggable: true,
          content: [
            new HTML({
              content:
                "<div id='" +
                sRegionId +
                "' style='width:100%;min-height:280px;'></div>",
            }),
          ],
          endButton: new Button({
            text: "Cancel",
            type: "Reject",
            press: function () {
              oDialog.close();
            },
          }),
          afterClose: function () {
            that._stopScanner();
            oDialog.destroy();
          },
        });

        oDialog.open();

        setTimeout(function () {
          that._startScanner(sRegionId, oDialog);
        }, 200);
      },

      _startScanner: function (sRegionId, oDialog) {
        var that = this;

        if (typeof Html5Qrcode === "undefined") {
          MessageBox.error("Barcode scanner library failed to load.");
          oDialog.close();
          return;
        }

        var oHtml5QrCode = new Html5Qrcode(sRegionId);
        this._oHtml5QrCode = oHtml5QrCode;
        this._bScanHandled = false;

        oHtml5QrCode
          .start(
            { facingMode: "environment" },
            { fps: 10, qrbox: { width: 250, height: 150 } },
            function (sDecodedText) {
              if (that._bScanHandled) {
                return;
              }
              that._bScanHandled = true;

              console.log("🟡 Scanned barcode value:", sDecodedText);
              oDialog.close();
              that._applyScannedMaterialDoc(sDecodedText);
            },
            function () {
              // Per-frame "not found" callback - ignore, keep scanning.
            },
          )
          .catch(function (oError) {
            console.log("🔴 Scanner start failed:", oError);
            MessageBox.error(
              "Could not access the camera. Please check permissions and try again.",
            );
            oDialog.close();
          });
      },

      _stopScanner: function () {
        var oHtml5QrCode = this._oHtml5QrCode;
        this._oHtml5QrCode = null;

        if (oHtml5QrCode) {
          oHtml5QrCode.stop().catch(function () {
            // Already stopped/never started - ignore.
          });
        }
      },

      /**
       * Extracts the material doc number (and doc year, if present) from a
       * decoded barcode value like "Material Doc-4904980047,Doc Year-2026"
       * and applies them via the Material Doc/Doc Year filter fields.
       */
      _applyScannedMaterialDoc: function (sDecodedText) {
        var sDocMatch = /Material\s*Doc\s*-\s*(\d+)/i.exec(sDecodedText || "");

        if (!sDocMatch) {
          MessageBox.error("Invalid QR code scanned.");
          return;
        }

        var sMaterialDoc = sDocMatch[1];
        var sYearMatch = /Doc\s*Year\s*-\s*(\d+)/i.exec(sDecodedText || "");
        var sMaterialDocYear = sYearMatch ? sYearMatch[1] : "";

        this._applyMaterialDocFilterFields(sMaterialDoc, sMaterialDocYear);
      },

      // ─────────────────────────────────────────────────────────────
      // PHYSICAL QR SCANNER INPUT (keyboard-wedge scanner sends Enter)
      // ─────────────────────────────────────────────────────────────

      /**
       * Scanned label (normalised: lowercase, letters only) -> filter input id.
       */
      _mQrFieldMap: {
        materialdoc: "filterMaterialDoc",
        materialdocument: "filterMaterialDoc",
        docyear: "filterMaterialDocYear",
        materialdocyear: "filterMaterialDocYear",
        order: "filterOrder",
        orderno: "filterOrder",
        reservationno: "filterReservationNumber",
        reservationnumber: "filterReservationNumber",
        reservation: "filterReservationNumber",
        issueloc: "filterIssueSloc",
        issuesloc: "filterIssueSloc",
        receivingloc: "filterReceiveSloc",
        receiveloc: "filterReceiveSloc",
        receivesloc: "filterReceiveSloc",
        department: "filterDepartment",
        house: "filterHouse",
        houseid: "filterHouse",
      },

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
       * Parses scanned text such as "Material Doc-4904980047,Doc Year-2026"
       * into { filterInputId: value }. Unknown labels are ignored.
       */
      _parseQrScan: function (sText) {
        var mResult = {};
        (sText || "")
          .split(/[,;|\r\n]+/)
          .forEach(function (sPart) {
            var aMatch = /^\s*([A-Za-z][A-Za-z .]*?)\s*[-:=]\s*(\S.*?)\s*$/.exec(
              sPart,
            );
            if (!aMatch) {
              return;
            }
            var sKey = aMatch[1].toLowerCase().replace(/[^a-z]/g, "");
            var sInputId = this._mQrFieldMap[sKey];
            if (sInputId) {
              mResult[sInputId] = aMatch[2];
            }
          }, this);
        return mResult;
      },

      onQrScanInputSubmit: function (oEvent) {
        var oInput = oEvent.getSource();
        var sScanned = (oInput.getValue() || "").trim();

        oInput.setValue("");
        if (!sScanned) {
          this._focusQrScanInput();
          return;
        }
        console.log("🟡 Scanner input value:", sScanned);

        var mFields = this._parseQrScan(sScanned);

        if (!mFields.filterMaterialDoc) {
          MessageBox.error(
            "Invalid QR code scanned. Material Doc is missing.",
            { onClose: this._focusQrScanInput.bind(this) },
          );
          return;
        }

        var oSearchField = this.byId("confirmationSearchField");
        if (oSearchField) {
          oSearchField.setValue("");
        }
        this._clearFilterFields();
        Object.keys(mFields).forEach(function (sInputId) {
          this.byId(sInputId).setValue(mFields[sInputId]);
        }, this);

        this.onApplyFilters();
        this._focusQrScanInput();
      },

      // ─────────────────────────────────────────────────────────────
      // ACTIONS
      // ─────────────────────────────────────────────────────────────

      /**
       * Opens the Print Receiving Slip app for the panel the button was
       * pressed in, passing the material doc/year as query params.
       */
      onPrintMaterialReceiptSlip: function (oEvent) {
        var oConfirmation = oEvent
          .getSource()
          .getBindingContext("confirmationsModel")
          .getObject();

        window.open(
          Print_Receiving_Slip_Url +
            "?doctype=receiving" +
            "&materialDoc=" +
            encodeURIComponent(oConfirmation.materialDoc) +
            "&materialDocYear=" +
            encodeURIComponent(oConfirmation.materialDocYear),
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
        var bAuthorized = aAppIds.indexOf("receipt_list") !== -1;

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
