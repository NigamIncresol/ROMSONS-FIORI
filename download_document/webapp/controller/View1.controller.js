sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/ui/core/Item",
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
    Item,
    HTML,
    MessageToast,
    MessageBox,
    SelectDialog,
    StandardListItem,
    Filter,
    FilterOperator,
  ) {
    "use strict";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      // download_document serves four print apps, selected by ?doctype=
      get "x-rk-appid"() {
        var t = new URLSearchParams(window.location.search).get("doctype") || "";
        return (
          {
            jobcard: "jobcard_print",
            requisition: "reservation_print",
            issue: "issue_print",
            receiving: "receipt_print",
          }[t] || "jobcard_print"
        );
      },
    };

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";
    const Login_Url = "http://localhost:9000/index.html";
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";

    // ─────────────────────────────────────────────────────────────
    // DOCUMENT TYPE CONFIG
    // Selected via the "doctype" URL param: jobcard | requisition | issue | receiving
    // Each type defines which filter fields are shown ("fields"), how to
    // validate them, how to build the API URL, and the summary line shown
    // once a document is found/not found.
    // ─────────────────────────────────────────────────────────────
    const DOC_TYPES = {
      jobcard: {
        title: "Job Card Download",
        icon: "sap-icon://print",
        goText: "Find",
        foundLabel: "Job card found",
        notFoundLabel: "Job card not found",
        emptyTitle: "Print a Job Card",
        emptyText:
          "Enter an Order ID, select a shift and click Find to generate the job card.",
        fields: "orderShiftDate",
        needsShiftList: true,
        validate: function (v) {
          if (!v.order) return "Please enter an Order ID.";
          if (!v.date) return "Please select a date.";
          if (!v.shift) return "Please select a shift.";
          return null;
        },
        buildUrl: function (v) {
          var sDateTime = v.date + "T00:00:00";
          return (
            Base_url +
            "/api/productionOrder/printJobCard/" +
            encodeURIComponent(v.order) +
            "/" +
            encodeURIComponent(v.shift) +
            "/" +
            encodeURIComponent(sDateTime)
          );
        },
        summary: function (v) {
          return (
            "Order: " +
            v.order +
            "  |  Date: " +
            v.date +
            "  |  Shift: " +
            v.shift
          );
        },
      },
      requisition: {
        title: "Reservation Slip Download",
        icon: "sap-icon://request",
        goText: "Find",
        foundLabel: "Reservation slip found",
        notFoundLabel: "Reservation slip not found",
        emptyTitle: "Download a Reservation Slip",
        emptyText:
          "Enter a Reservation Number and click Find to generate the slip.",
        fields: "reservation",
        needsShiftList: false,
        validate: function (v) {
          if (!v.reservationNumber) return "Please enter a Reservation Number.";
          return null;
        },
        buildUrl: function (v) {
          return (
            Base_url +
            "/api/materials/printReservationSlip/" +
            encodeURIComponent(v.reservationNumber)
          );
        },
        summary: function (v) {
          return "Reservation Number: " + v.reservationNumber;
        },
      },
      issue: {
        title: "Material Issue Slip Download",
        icon: "sap-icon://shipping-status",
        goText: "Find",
        foundLabel: "Material issue slip found",
        notFoundLabel: "Material issue slip not found",
        emptyTitle: "Download a Material Issue Slip",
        emptyText:
          "Enter the Material Document number and year, then click Find.",
        fields: "materialDoc",
        f4App: "issue_print",
        f4Years: "issue_doc_years",
        f4Docs: "issue_docs",
        needsShiftList: false,
        validate: function (v) {
          if (!v.materialDoc) return "Please enter a Material Document number.";
          if (!v.materialDocYear)
            return "Please enter the Material Document Year.";
          return null;
        },
        buildUrl: function (v) {
          return (
            Base_url +
            "/api/materials/printMaterialIssueSlip/" +
            encodeURIComponent(v.materialDoc) +
            "/" +
            encodeURIComponent(v.materialDocYear)
          );
        },
        summary: function (v) {
          return (
            "Material Doc: " + v.materialDoc + "  |  Year: " + v.materialDocYear
          );
        },
      },
      receiving: {
        title: "Material Receipt Slip Download",
        icon: "sap-icon://sales-order-item",
        goText: "Find",
        foundLabel: "Material receipt slip found",
        notFoundLabel: "Material receipt slip not found",
        emptyTitle: "Download a Material Receipt Slip",
        emptyText:
          "Enter the Material Document number and year, then click Find.",
        fields: "materialDoc",
        f4App: "receipt_print",
        f4Years: "receipt_doc_years",
        f4Docs: "receipt_docs",
        needsShiftList: false,
        validate: function (v) {
          if (!v.materialDoc) return "Please enter a Material Document number.";
          if (!v.materialDocYear)
            return "Please enter the Material Document Year.";
          return null;
        },
        buildUrl: function (v) {
          return (
            Base_url +
            "/api/materials/printMaterialReceiptSlip/" +
            encodeURIComponent(v.materialDoc) +
            "/" +
            encodeURIComponent(v.materialDocYear)
          );
        },
        summary: function (v) {
          return (
            "Material Doc: " + v.materialDoc + "  |  Year: " + v.materialDocYear
          );
        },
      },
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

    return Controller.extend("downloaddocument.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "downloaddocument/images/logoNew.svg",
            );
            this.byId("logoImage").setSrc(sImageUrl);

            if (!this._bQrFocused) {
              this._bQrFocused = true;
              setTimeout(
                function () {
                  this.byId("qrInput").focus();
                }.bind(this),
                400,
              );
            }
          }.bind(this),
        );

        const oUrlParams = new URLSearchParams(window.location.search);
        const sOrderId = oUrlParams.get("order") || "";
        const sToday = new Date().toISOString().split("T")[0];

        const sRequestedDocType = (
          oUrlParams.get("doctype") || ""
        ).toLowerCase();
        const sDocType = DOC_TYPES[sRequestedDocType]
          ? sRequestedDocType
          : "jobcard";
        this._oDocConfig = DOC_TYPES[sDocType];

        this.getView().setModel(
          new JSONModel({
            employeeId: "",
            plant: "",
            order: sOrderId,
            orderInput: sOrderId,
            selectedDate: oUrlParams.get("date") || sToday,
            shiftEnabled: false,
            selectedShift: oUrlParams.get("shift") || "",
            reservationNumberInput: oUrlParams.get("reservationNumber") || "",
            materialDocInput: oUrlParams.get("materialDoc") || "",
            materialDocYearInput: oUrlParams.get("materialDocYear") || "",
            qrInput: "",
            appliedSummary: "",
            resultVisible: false,
            errorVisible: false,
            errorMessage: "",
            pdfUrl: "",
            docType: sDocType,
            docTitle: this._oDocConfig.title,
            docIcon: this._oDocConfig.icon,
            goText: this._oDocConfig.goText,
            foundLabel: this._oDocConfig.foundLabel,
            notFoundLabel: this._oDocConfig.notFoundLabel,
            emptyTitle: this._oDocConfig.emptyTitle,
            emptyText: this._oDocConfig.emptyText,
            showOrderShiftDate: this._oDocConfig.fields === "orderShiftDate",
            showReservationField: this._oDocConfig.fields === "reservation",
            showMaterialDocFields: this._oDocConfig.fields === "materialDoc",
            materialF4: !!this._oDocConfig.f4App,
          }),
          "appModel",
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
              this._autoApplyFromQuery();
            }
          }.bind(this),
          300,
        );
      },

      // ─────────────────────────────────────────────────────────────
      // AUTO-APPLY FROM QUERY STRING
      // If the URL already supplies all fields required by the current
      // doctype, run the search automatically instead of waiting for the
      // user to click Find.
      // ─────────────────────────────────────────────────────────────
      _autoApplyFromQuery: function () {
        var oModel = this.getView().getModel("appModel");
        var oValues = {
          order: (oModel.getProperty("/orderInput") || "").trim(),
          date: oModel.getProperty("/selectedDate"),
          shift: oModel.getProperty("/selectedShift"),
          reservationNumber: (
            oModel.getProperty("/reservationNumberInput") || ""
          ).trim(),
          materialDoc: (oModel.getProperty("/materialDocInput") || "").trim(),
          materialDocYear: (
            oModel.getProperty("/materialDocYearInput") || ""
          ).trim(),
        };

        if (!this._oDocConfig.validate(oValues)) {
          this.onGoPrintJobCard();
        }
      },

      // ─────────────────────────────────────────────────────────────
      // VALUE HELP (F4) – job card: order, shift date, shift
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
            Base_url +
            "/api/f4/" +
            (sHelpId.indexOf("/") > -1 ? sHelpId : "jobcard_print/" + sHelpId) +
            "?" +
            $.param(oParams),
          method: "GET",
          headers: ngrokHeaders,
          dataType: "json",
        });
      },

      _openValueHelp: function (
        sTitle,
        sHelpId,
        oExtraParams,
        fnSelected,
        bTextAsTitle,
      ) {
        var that = this;
        sapValueHelp({
          view: this.getView(),
          title: sTitle,
          map: function (r) {
            var sKey = String(r.key);
            return {
              key: sKey,
              title: bTextAsTitle ? r.text || sKey : sKey,
              desc: bTextAsTitle
                ? ""
                : [r.text, r.info].filter(Boolean).join("  |  "),
            };
          },
          request: function (oParams) {
            return that._loadF4(sHelpId, Object.assign({}, oExtraParams, oParams));
          },
          onSelect: function (oItem) {
            fnSelected(oItem.key);
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // QR SCAN (job card) – html5-qrcode, scans once then stops
      // ─────────────────────────────────────────────────────────────
      onScanQr: function () {
        var that = this;
        if (typeof Html5Qrcode === "undefined") {
          MessageBox.error("QR scanner library not loaded.");
          return;
        }

        var oScanner = null;
        var fnStop = function () {
          if (!oScanner) {
            return Promise.resolve();
          }
          var o = oScanner;
          oScanner = null;
          return o
            .stop()
            .catch(function () {})
            .then(function () {
              try {
                o.clear();
              } catch (e) {}
            });
        };

        var oDialog = new Dialog({
          title: "Scan Job Card QR",
          contentWidth: "340px",
          content: [
            new HTML({
              content:
                "<div id='qrScanReader' style='width:100%;min-height:260px'></div>",
            }),
          ],
          endButton: new Button({
            text: "Cancel",
            press: function () {
              fnStop().then(function () {
                oDialog.close();
              });
            },
          }),
          afterClose: function () {
            fnStop();
            oDialog.destroy();
          },
        });

        oDialog.attachAfterOpen(function () {
          oScanner = new Html5Qrcode("qrScanReader");
          oScanner
            .start(
              { facingMode: "environment" },
              { fps: 10, qrbox: { width: 220, height: 220 } },
              function (sText) {
                fnStop().then(function () {
                  oDialog.close();
                  that._processQrScanResult(sText);
                });
              },
              function () {},
            )
            .catch(function () {
              oScanner = null;
              oDialog.close();
              MessageBox.error("Unable to access the camera.");
            });
        });
        oDialog.open();
      },

      // 2D hardware scanner types the QR text into the field, then sends Enter
      onQrInputSubmit: function () {
        var oModel = this.getView().getModel("appModel");
        var sText = (oModel.getProperty("/qrInput") || "").trim();
        oModel.setProperty("/qrInput", "");
        if (!sText) {
          return;
        }
        this._processQrScanResult(sText);
        setTimeout(
          function () {
            this.byId("qrInput").focus();
          }.bind(this),
          0,
        );
      },

      _processQrScanResult: function (sText) {
        if (this._oDocConfig === DOC_TYPES.requisition) {
          // Expected format: "Reservation No-368126"
          var aRes = /^\s*Reservation\s*No\s*[-:]\s*(\d+)\s*$/i.exec(
            String(sText),
          );
          if (!aRes) {
            MessageBox.error("Invalid QR scanned.");
            return;
          }
          this.getView()
            .getModel("appModel")
            .setProperty("/reservationNumberInput", aRes[1]);
          this.onGoPrintJobCard();
          return;
        }

        if (this._oDocConfig.fields === "materialDoc") {
          // Expected format: "Material Doc-4904980045,Doc Year-2026"
          var aMat =
            /Material\s*Doc\s*[-:]\s*(\d+)\s*,\s*Doc\s*Year\s*[-:]\s*(\d{4})/i.exec(
              String(sText),
            );
          if (!aMat) {
            MessageBox.error("Invalid QR scanned.");
            return;
          }
          var oMatModel = this.getView().getModel("appModel");
          oMatModel.setProperty("/materialDocInput", aMat[1]);
          oMatModel.setProperty("/materialDocYearInput", aMat[2]);
          this.onGoPrintJobCard();
          return;
        }

        var oData = null;
        try {
          oData = JSON.parse(sText);
        } catch (e) {
          oData = null;
        }

        var sOrder = oData && String(oData["Order No"] || "").trim();
        var sShift = oData && String(oData["Shift ID"] || "").trim();
        var aDate =
          oData &&
          /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(
            String(oData["Shift Date"] || "").trim(),
          );

        if (!sOrder || !sShift || !aDate) {
          MessageBox.error("Invalid QR scanned.");
          return;
        }

        var oModel = this.getView().getModel("appModel");
        oModel.setProperty("/orderInput", sOrder.replace(/^0+(?=\d)/, ""));
        oModel.setProperty("/selectedShift", sShift);
        oModel.setProperty(
          "/selectedDate",
          aDate[3] + "-" + aDate[2] + "-" + aDate[1],
        );
        this.onGoPrintJobCard();
      },

      onMaterialDocYearValueHelp: function () {
        var oModel = this.getView().getModel("appModel");
        this._openValueHelp(
          "Select Material Doc Year",
          this._oDocConfig.f4App + "/" + this._oDocConfig.f4Years,
          {},
          function (s) {
            oModel.setProperty("/materialDocYearInput", s);
          },
        );
      },

      onMaterialDocValueHelp: function () {
        var oModel = this.getView().getModel("appModel");
        this._openValueHelp(
          "Select Material Document",
          this._oDocConfig.f4App + "/" + this._oDocConfig.f4Docs,
          { year: (oModel.getProperty("/materialDocYearInput") || "").trim() },
          function (s) {
            oModel.setProperty("/materialDocInput", s);
          },
        );
      },

      onReservationValueHelp: function () {
        var oModel = this.getView().getModel("appModel");
        this._openValueHelp(
          "Select Reservation",
          "reservation_print/reservations",
          {},
          function (s) {
            oModel.setProperty("/reservationNumberInput", s);
          },
        );
      },

      onOrderValueHelp: function () {
        var oModel = this.getView().getModel("appModel");
        this._openValueHelp(
          "Select Order",
          "orders_with_jobcards",
          {},
          function (s) {
            oModel.setProperty("/orderInput", s);
          },
        );
      },

      onShiftDateValueHelp: function () {
        var oModel = this.getView().getModel("appModel");
        this._openValueHelp(
          "Select Shift Date",
          "shift_dates_jobcards",
          { order: (oModel.getProperty("/orderInput") || "").trim() },
          function (s) {
            // key is yyyyMMdd; the model/API use yyyy-MM-dd
            oModel.setProperty(
              "/selectedDate",
              s.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"),
            );
          },
          true,
        );
      },

      onShiftValueHelp: function () {
        var oModel = this.getView().getModel("appModel");
        this._openValueHelp(
          "Select Shift",
          "shifts",
          {
            order: (oModel.getProperty("/orderInput") || "").trim(),
            shiftDate: oModel.getProperty("/selectedDate"),
          },
          function (s) {
            oModel.setProperty("/selectedShift", s);
          },
        );
      },

      // ─────────────────────────────────────────────────────────────
      // DOCUMENT DOWNLOAD (job card / reservation / issue / receipt slip)
      // ─────────────────────────────────────────────────────────────
      onGoPrintJobCard: function () {
        var oModel = this.getView().getModel("appModel");
        var oDocConfig = this._oDocConfig;

        var oValues = {
          order: (oModel.getProperty("/orderInput") || "").trim(),
          date: oModel.getProperty("/selectedDate"),
          shift: oModel.getProperty("/selectedShift"),
          reservationNumber: (
            oModel.getProperty("/reservationNumberInput") || ""
          ).trim(),
          materialDoc: (oModel.getProperty("/materialDocInput") || "").trim(),
          materialDocYear: (
            oModel.getProperty("/materialDocYearInput") || ""
          ).trim(),
        };

        var sValidationError = oDocConfig.validate(oValues);
        if (sValidationError) {
          MessageToast.show(sValidationError);
          return;
        }

        oModel.setProperty("/appliedSummary", oDocConfig.summary(oValues));
        oModel.setProperty("/resultVisible", false);
        oModel.setProperty("/errorVisible", false);

        var oCookies = this._parseCookies();
        var sUrl =
          oDocConfig.buildUrl(oValues) +
          "?" +
          $.param({
            employeeId: oCookies["employeeId"],
            sessionId: oCookies["sessionId"],
            plant: oCookies["plant"],
          });

        this.getView().setBusy(true);

        var that = this;
        var oNativeXhr;
        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          xhrFields: {
            responseType: "arraybuffer",
          },
          xhr: function () {
            oNativeXhr = $.ajaxSettings.xhr();
            return oNativeXhr;
          },
          complete: function (jqXHR) {
            that.getView().setBusy(false);

            console.log("API response headers:", jqXHR.getAllResponseHeaders());

            var fnShowError = function (sMsg) {
              oModel.setProperty("/errorMessage", sMsg);
              oModel.setProperty("/errorVisible", true);
            };

            if (jqXHR.status === 0) {
              fnShowError("Network error. Please try again.");
              return;
            }

            var aBytes = new Uint8Array(oNativeXhr.response || []);
            // JSON error payloads start with '{' (0x7B); PDF payloads start with '%PDF' (0x25)
            var bIsJson = aBytes.length > 0 && aBytes[0] === 0x7b;

            var oResp = null;
            if (bIsJson) {
              try {
                oResp = JSON.parse(new TextDecoder("utf-8").decode(aBytes));
              } catch (e) {
                oResp = null;
              }
            }

            console.log(
              "API response:",
              bIsJson ? oResp : "<binary PDF, " + aBytes.length + " bytes>",
            );

            if (jqXHR.status === 200 && oResp && oResp.success === false) {
              var sErrMsg =
                (oResp.error &&
                  oResp.error.error &&
                  oResp.error.error.message &&
                  oResp.error.error.message.value) ||
                oResp.message ||
                "Failed to fetch document.";
              fnShowError(sErrMsg);
            } else if (jqXHR.status === 200 && !bIsJson) {
              var pdfBlob = new Blob([aBytes], {
                type: "application/pdf",
              });
              var pdfUrl = URL.createObjectURL(pdfBlob);
              oModel.setProperty("/pdfUrl", pdfUrl);
              oModel.setProperty("/resultVisible", true);
              if (that._isMobile()) {
                // core:HTML re-renders asynchronously; wait for the host div
                setTimeout(function () {
                  that._renderPdfPages(aBytes.slice());
                }, 300);
              }
            } else {
              var sMsg =
                (oResp &&
                  oResp.error &&
                  oResp.error.error &&
                  oResp.error.error.message &&
                  oResp.error.error.message.value) ||
                (oResp && oResp.message) ||
                "Failed to fetch document.";
              fnShowError(sMsg);
            }
          },
        });
      },

      onDownloadDocument: function () {
        var oModel = this.getView().getModel("appModel");
        var sPdfUrl = oModel.getProperty("/pdfUrl");
        if (!sPdfUrl) {
          return;
        }
        var sName =
          (oModel.getProperty("/docType") +
            "_" +
            (oModel.getProperty("/appliedSummary") || ""))
            .replace(/[^A-Za-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "") + ".pdf";

        var oLink = document.createElement("a");
        oLink.href = sPdfUrl;
        oLink.download = sName;
        document.body.appendChild(oLink);
        oLink.click();
        document.body.removeChild(oLink);
      },

      onOpenDocument: function () {
        var sPdfUrl = this.getView()
          .getModel("appModel")
          .getProperty("/pdfUrl");
        if (sPdfUrl) {
          window.open(sPdfUrl, "_blank");
        }
      },

      // ─────────────────────────────────────────────────────────────
      // FORMATTERS
      // ─────────────────────────────────────────────────────────────
      // Mobile browsers (Android/iOS Chrome) cannot show a PDF inside an
      // iframe, so there the pages are drawn onto canvases with pdf.js.
      _isMobile: function () {
        return !sap.ui.Device.system.desktop || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      },

      _renderPdfPages: function (aBytes) {
        var oHost = document.getElementById("pdfCanvasHost");
        if (!oHost || typeof pdfjsLib === "undefined") {
          return;
        }
        pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        oHost.innerHTML = "";

        pdfjsLib
          .getDocument({ data: aBytes })
          .promise.then(function (oPdf) {
            var iWidth = oHost.clientWidth - 2;
            var fnPage = function (iNum) {
              if (iNum > oPdf.numPages) {
                return;
              }
              oPdf.getPage(iNum).then(function (oPage) {
                var oBase = oPage.getViewport({ scale: 1 });
                var fRatio = window.devicePixelRatio || 1;
                var fScale = (iWidth / oBase.width) * fRatio;
                var oViewport = oPage.getViewport({ scale: fScale });
                var oCanvas = document.createElement("canvas");
                oCanvas.width = oViewport.width;
                oCanvas.height = oViewport.height;
                oCanvas.style.width = "100%";
                oCanvas.style.display = "block";
                oCanvas.style.marginBottom = "8px";
                oHost.appendChild(oCanvas);
                oPage
                  .render({
                    canvasContext: oCanvas.getContext("2d"),
                    viewport: oViewport,
                  })
                  .promise.then(function () {
                    fnPage(iNum + 1);
                  });
              });
            };
            fnPage(1);
          })
          .catch(function () {
            MessageToast.show("Unable to display the PDF.");
          });
      },

      formatPdfIframe: function (sPdfUrl) {
        if (!sPdfUrl) {
          return "";
        }
        if (this._isMobile()) {
          return "<div id='pdfCanvasHost' class='jobCardPdfViewer jobCardPdfCanvasHost'></div>";
        }
        return (
          "<iframe class='jobCardPdfViewer' src='" +
          sPdfUrl.replace(/'/g, "&#39;") +
          "'></iframe>"
        );
      },

      // ─────────────────────────────────────────────────────────────
      // LOGOUT
      // ─────────────────────────────────────────────────────────────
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
              var sExpired = "; path=/; max-age=0";
              document.cookie = "employeeId=" + sExpired;
              document.cookie = "sessionId=" + sExpired;
              document.cookie = "plant=" + sExpired;
              document.cookie = "username=" + sExpired;
              document.cookie = "appIds=" + sExpired;
              window.location.href = Login_Url;
            }
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // SESSION GUARD
      // ─────────────────────────────────────────────────────────────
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

      _enforceSession: function () {
        var oCookies = this._parseCookies();
        var aMissing = ["employeeId", "sessionId", "plant"].filter(
          function (k) {
            return !oCookies[k];
          },
        );
        // download_document serves four print apps, selected by ?doctype=
        var mDocApp = {
          jobcard: "jobcard_print",
          requisition: "reservation_print",
          issue: "issue_print",
          receiving: "receipt_print",
        };
        var sDocType = (
          new URLSearchParams(window.location.search).get("doctype") || ""
        ).toLowerCase();
        var sRequiredAppId = mDocApp[sDocType] || "jobcard_print";

        // Check app authorization via appIds cookie
        var sAppIds = oCookies["appIds"] || "";
        var aAppIds = sAppIds.split(",").map(function (s) { return s.trim(); });
        var bAuthorized = aAppIds.indexOf(sRequiredAppId) !== -1;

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
      // HELPERS
      // ─────────────────────────────────────────────────────────────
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
