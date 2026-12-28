sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Text",
    "sap/ui/core/HTML",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/SearchField",
    "sap/ui/table/Column",
    "sap/m/ObjectNumber",
    "sap/m/Input",
    "sap/m/Label",
    "sap/m/VBox",
    "sap/m/ObjectListItem",
    "sap/m/ObjectStatus",
    "sap/m/CheckBox",
  ],
  function (
    Controller,
    JSONModel,
    Dialog,
    Button,
    Text,
    HTML,
    MessageBox,
    MessageToast,
    List,
    StandardListItem,
    SearchField,
    UiColumn,
    ObjectNumber,
    Input,
    Label,
    VBox,
    ObjectListItem,
    ObjectStatus,
    CheckBox,
  ) {
    "use strict";

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "material_doc_list",
    };

    //Localhost Urls
    const Login_Url = "http://localhost:9000/index.html";

    //Internal Urls
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";

    // Production URLs
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";

    // Value help (F4) app id: GET /api/f4/:appId/:helpId
    const F4_APP_ID = "material_doc_list";
    const F4_PAGE_SIZE = 50;

    // Header filters with value help.
    // bundle: true  -> small list, loaded once and cached for the session
    // bundle: false -> large list, loaded page by page (top/skip + Load More)
    const F4_FIELDS = {
      MATNR: { label: "Material", helpId: "materials", bundle: false },
      WERKS: { label: "Plant", helpId: "plants", bundle: true },
      LGORT: { label: "Storage Location", helpId: "storage_locations", bundle: true },
      CHARG: { label: "Batch", helpId: "plant_batches", bundle: false },
      LIFNR: { label: "Vendor", helpId: "vendors", bundle: false },
      KUNNR: { label: "Customer", helpId: "customers", bundle: false },
      BWART: { label: "Movement Type", helpId: "movement_types", bundle: false },
      SOBKZ: { label: "Special Stock", helpId: "special_stocks", bundle: true },
      AUFNR: { label: "Order", helpId: "plant_orders", bundle: false },
      VGART: { label: "Transaction Type", helpId: "transaction_types", bundle: true },
    };

    // All header filter fields (incl. Posting Date range and Reference)
    const EMPTY_FILTERS = {
      MATNR: "",
      WERKS: "",
      LGORT: "",
      CHARG: "",
      LIFNR: "",
      KUNNR: "",
      BWART: "",
      SOBKZ: "",
      AUFNR: "",
      VGART: "",
      BUDAT_FROM: null,
      BUDAT_TO: null,
      XBLNR: "",
    };

    // Goods movements: GET /api/materials/zmb51/:employeeId/:sessionId
    const PAGE_SIZE = 100;

    // Saved table layouts (visible columns) per user:
    // GET /api/layout, POST /api/layout, PUT /api/layout/:appId/:empId/:name
    const LAYOUT_APP_ID = "material_doc_list";

    // Header filter field -> OData property used in $filter
    const ODATA_FIELDS = {
      MATNR: "Matnr",
      WERKS: "Werks",
      LGORT: "Lgort",
      CHARG: "Charg",
      LIFNR: "Lifnr",
      KUNNR: "Kunnr",
      BWART: "Bwart",
      SOBKZ: "Sobkz",
      AUFNR: "Aufnr",
      VGART: "Vgart",
      XBLNR: "Xblnr",
    };

    // ZMB51 table columns (order = display order).
    // type: "date" -> /Date(ms)/ shown as DD.MM.YYYY (sorted by date)
    //       "time" -> PT..H..M..S shown as HH:MM:SS
    //       "qty" / "amount" -> numeric, right aligned, negatives in red
    const COLUMNS = [
      { key: "Mblnr", label: "Material Document", width: "9rem" },
      { key: "Mjahr", label: "Doc Year", width: "5rem" },
      { key: "Zeile", label: "Item", width: "4rem" },
      { key: "Budat", label: "Posting Date", width: "7rem", type: "date" },
      { key: "Bwart", label: "Movement Type", width: "6rem" },
      { key: "Btext", label: "Movement Type Text", width: "11rem" },
      { key: "Shkzg", label: "Debit / Credit", width: "6rem" },
      { key: "Matnr", label: "Material", width: "10rem" },
      { key: "Maktx", label: "Material Description", width: "15rem" },
      { key: "Matkl", label: "Material Group", width: "6rem" },
      { key: "Wgbez", label: "Material Group Desc.", width: "9rem" },
      { key: "Werks", label: "Plant", width: "5rem" },
      { key: "Name1", label: "Plant Name", width: "8rem" },
      { key: "Lgort", label: "Storage Location", width: "6rem" },
      { key: "Charg", label: "Batch", width: "7rem" },
      { key: "Hsdat", label: "Mfg. Date", width: "7rem", type: "date" },
      { key: "Vfdat", label: "Expiry Date", width: "7rem", type: "date" },
      { key: "Sobkz", label: "Special Stock", width: "5rem" },
      { key: "Erfmg", label: "Qty in Unit of Entry", width: "8rem", type: "qty" },
      { key: "Erfme", label: "Unit of Entry", width: "5rem" },
      { key: "Menge", label: "Quantity", width: "7rem", type: "qty" },
      { key: "Meins", label: "Base Unit", width: "5rem" },
      { key: "Dmbtr", label: "Amount in LC", width: "8rem", type: "amount" },
      { key: "Waers", label: "Currency", width: "5rem" },
      { key: "Aufnr", label: "Order", width: "7rem" },
      { key: "Rsnum", label: "Reservation", width: "7rem" },
      { key: "Rspos", label: "Res. Item", width: "5rem" },
      { key: "Ebeln", label: "Purchase Order", width: "8rem" },
      { key: "Ebelp", label: "PO Item", width: "5rem" },
      { key: "Lifnr", label: "Vendor", width: "7rem" },
      { key: "Kunnr", label: "Customer", width: "7rem" },
      { key: "Kostl", label: "Cost Center", width: "7rem" },
      { key: "Vgart", label: "Transaction Type", width: "6rem" },
      { key: "Xblnr", label: "Reference", width: "8rem" },
      { key: "Bktxt", label: "Document Header Text", width: "10rem" },
      { key: "Sgtxt", label: "Item Text", width: "10rem" },
      { key: "Bldat", label: "Document Date", width: "7rem", type: "date" },
      { key: "Cpudt", label: "Entry Date", width: "7rem", type: "date" },
      { key: "Cputm", label: "Entry Time", width: "6rem", type: "time" },
      { key: "Usnam", label: "User Name", width: "8rem" },
      { key: "Bukrs", label: "Company Code", width: "5rem" },
    ];

    // SAP placeholder values ("0000", "00000000") shown as blank
    const BLANK_IF_ZERO = ["Rsnum", "Rspos", "Ebelp"];

    const DEBIT_CREDIT = { S: "Debit", H: "Credit" };

    // Apply needs at least one of these (or a Posting Date) to be filled
    const REQUIRED_FILTER_FIELDS = ["MATNR", "CHARG", "AUFNR", "XBLNR"];
    const REQUIRED_FILTER_MSG =
      "Enter a Posting Date, Material, Batch, Order or Reference";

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

    return Controller.extend("materialdocumentlist.controller.View1", {
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            this.byId("logoImage").setSrc(
              sap.ui.require.toUrl("materialdocumentlist/images/logoNew.svg"),
            );
          }.bind(this),
        );

        this.getView().setModel(
          new JSONModel({ employeeId: "", plant: "" }),
          "appModel",
        );

        this.getView().setModel(
          new JSONModel(Object.assign({}, EMPTY_FILTERS)),
          "filterModel",
        );
        this._mF4Cache = {};
        this._iPage = 0;

        this.getView().setModel(
          new JSONModel({
            items: [],
            loaded: false, // table is shown only after Apply has loaded data
            layoutName: "", // name of the layout currently applied
            hasPrev: false,
            hasNext: false,
            showPager: false,
            pageText: "",
            summaryText: REQUIRED_FILTER_MSG + " and click Apply.",
          }),
          "gmModel",
        );
        this.getView().getModel("gmModel").setSizeLimit(100000);
        this._buildTable();

        setTimeout(
          function () {
            var oCookies = this._parseCookies();
            var oModel = this.getView().getModel("appModel");
            oModel.setProperty("/employeeId", oCookies["employeeId"] || "");
            oModel.setProperty("/plant", oCookies["plant"] || "");
            this.getView()
              .getModel("filterModel")
              .setProperty("/WERKS", oCookies["plant"] || "");

            if (this._enforceSession()) {
              this._startSessionCheck();
              this._loadLayouts();
            }
          }.bind(this),
          300,
        );
      },

      onExit: function () {
        clearInterval(this._oSessionCheckTimer);
      },

      // ─────────────────────────────────────────────────────────────
      // HEADER FILTERS
      // ─────────────────────────────────────────────────────────────

      /**
       * Builds the OData $filter string from the header filters, e.g.
       * Empid eq '9010' and Sesid eq '...' and Budat ge datetime'2026-12-01T00:00:00'
       * and Budat le datetime'2026-12-11T00:00:00' and Bwart eq '261'
       */
      _buildODataFilter: function () {
        var oData = this.getView().getModel("filterModel").getData();
        var oCookies = this._parseCookies();
        var q = function (v) {
          return "'" + String(v).replace(/'/g, "''") + "'";
        };
        var p = function (n) {
          return ("0" + n).slice(-2);
        };
        var toDateTime = function (d) {
          return (
            "datetime'" +
            d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
            "T00:00:00'"
          );
        };

        var aParts = [
          "Empid eq " + q(oCookies["employeeId"] || ""),
          "Sesid eq " + q(oCookies["sessionId"] || ""),
        ];
        if (oData.BUDAT_FROM) {
          aParts.push("Budat ge " + toDateTime(oData.BUDAT_FROM));
          aParts.push(
            "Budat le " + toDateTime(oData.BUDAT_TO || oData.BUDAT_FROM),
          );
        }
        Object.keys(ODATA_FIELDS).forEach(function (k) {
          var sVal = (oData[k] || "").trim();
          if (sVal) {
            aParts.push(ODATA_FIELDS[k] + " eq " + q(sVal));
          }
        });
        return aParts.join(" and ");
      },

      onApply: function () {
        var oData = this.getView().getModel("filterModel").getData();
        // At least one key filter is required (Plant alone is not enough)
        var bHasKeyFilter =
          !!oData.BUDAT_FROM ||
          REQUIRED_FILTER_FIELDS.some(function (k) {
            return !!(oData[k] || "").trim();
          });
        if (!bHasKeyFilter) {
          MessageBox.warning(REQUIRED_FILTER_MSG + ".", {
            title: "Filter Required",
          });
          return;
        }
        if (oData.BUDAT_FROM && oData.BUDAT_TO && oData.BUDAT_TO < oData.BUDAT_FROM) {
          MessageToast.show("Posting Date 'to' must not be before 'from'.");
          return;
        }
        this._sODataFilter = this._buildODataFilter();
        this._loadGoodsMovements(0);
      },

      // ── Pagination (PAGE_SIZE rows per page, server side via $top/$skip) ──
      onFirstPage: function () {
        this._loadGoodsMovements(0);
      },

      onPrevPage: function () {
        if (this._iPage > 0) {
          this._loadGoodsMovements(this._iPage - 1);
        }
      },

      onNextPage: function () {
        this._loadGoodsMovements(this._iPage + 1);
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // GET /api/materials/zmb51/:employeeId/:sessionId
      //     ?$filter=...&$orderby=Budat desc&$top=..&$skip=..
      // ─────────────────────────────────────────────────────────────

      /** Loads one page (0-based) of PAGE_SIZE rows and shows it in the table. */
      _loadGoodsMovements: function (iPage) {
        var that = this;
        var oCookies = this._parseCookies();
        var oPage = this.byId("dynamicPage");
        var oModel = this.getView().getModel("gmModel");
        oPage.setBusy(true);

        $.ajax({
          url:
            Base_url +
            "/api/materials/zmb51/" +
            encodeURIComponent(oCookies["employeeId"] || "") +
            "/" +
            encodeURIComponent(oCookies["sessionId"] || "") +
            "?" +
            $.param({
              $filter: this._sODataFilter,
              $orderby: "Budat desc",
              $top: PAGE_SIZE,
              $skip: iPage * PAGE_SIZE,
            }),
          method: "GET",
          headers: ngrokHeaders,
          dataType: "json",
          success: function (oResponse) {
            var aRows = (
              Array.isArray(oResponse)
                ? oResponse
                : (oResponse &&
                    ((oResponse.d && (oResponse.d.results || oResponse.d)) ||
                      oResponse.values ||
                      oResponse.results ||
                      oResponse.value ||
                      oResponse.data)) ||
                  []
            ).map(that._formatRow);

            // Next page turned out empty (previous page was exactly full):
            // stay on the current page and disable "Next".
            if (!aRows.length && iPage > 0) {
              oModel.setProperty("/hasNext", false);
              MessageToast.show("No more entries.");
              return;
            }

            that._iPage = iPage;
            that._aAllItems = aRows;
            that._buildTable();

            var iFrom = aRows.length ? iPage * PAGE_SIZE + 1 : 0;
            var iTo = iPage * PAGE_SIZE + aRows.length;
            oModel.setProperty("/items", aRows);
            oModel.setProperty("/loaded", true);
            oModel.setProperty("/hasPrev", iPage > 0);
            oModel.setProperty("/hasNext", aRows.length === PAGE_SIZE);
            oModel.setProperty("/showPager", iPage > 0 || aRows.length === PAGE_SIZE);
            oModel.setProperty("/pageText", "Page " + (iPage + 1));
            oModel.setProperty(
              "/summaryText",
              aRows.length
                ? "Showing entries " + iFrom + "–" + iTo +
                    " (page " + (iPage + 1) + ", " + PAGE_SIZE + " per page)"
                : "No material documents found for the selected filters.",
            );
            var oTable = that.byId("gmTable");
            if (oTable) {
              oTable.setFirstVisibleRow(0);
            }
          },
          error: function (oXhr) {
            if (!(that._aAllItems || []).length) {
              oModel.setProperty(
                "/summaryText",
                "Could not load material documents. Adjust the filters and click Apply to retry.",
              );
            }
            if (oXhr.status === 401) {
              sapShowError(oXhr, "Session is not valid. Please log in again.");
            } else {
              sapShowError(oXhr, "Could not load material documents. Please try again.");
            }
          },
          complete: function () {
            oPage.setBusy(false);
          },
        });
      },

      /** Builds the table columns once from the fixed COLUMNS definition. */
      _buildTable: function () {
        var oTable = this.byId("gmTable");
        if (!oTable || oTable.getColumns().length) {
          return;
        }
        var makeFormatter = function (iMinDec, iMaxDec) {
          return function (v) {
            if (v === null || v === undefined || v === "") {
              return "";
            }
            return Number(v).toLocaleString("en-IN", {
              minimumFractionDigits: iMinDec,
              maximumFractionDigits: iMaxDec,
            });
          };
        };
        COLUMNS.forEach(function (oCol) {
          var bNum = oCol.type === "qty" || oCol.type === "amount";
          var fmtNumber =
            oCol.type === "amount" ? makeFormatter(2, 2) : makeFormatter(0, 3);
          var oTemplate = bNum
            ? new ObjectNumber({
                number: {
                  path: "gmModel>" + oCol.key,
                  formatter: fmtNumber,
                },
                state: {
                  path: "gmModel>" + oCol.key,
                  formatter: function (v) {
                    return Number(v) < 0 ? "Error" : "None";
                  },
                },
                textAlign: "End",
              })
            : new Text({ text: "{gmModel>" + oCol.key + "}", wrapping: false });
          var oUiCol = new UiColumn({
            width: oCol.width,
            hAlign: bNum ? "End" : "Begin",
            label: new Text({ text: oCol.label, wrapping: true }),
            template: oTemplate,
            // dates sort on a hidden YYYYMMDD value, not the display text
            sortProperty: oCol.type === "date" ? oCol.key + "_sort" : oCol.key,
            filterProperty: oCol.key,
            autoResizable: true,
          });
          oUiCol.data("key", oCol.key); // used by Column Settings / Layouts
          oTable.addColumn(oUiCol);
        });
      },

      /**
       * Prepares one ZMB51 row for display: dates to DD.MM.YYYY (+ a sortable
       * "<field>_sort" value), times to HH:MM:SS, quantities/amounts to
       * numbers, S/H to Debit/Credit, and SAP zero placeholders to blank.
       */
      _formatRow: function (oRow) {
        var oOut = {};
        var p = function (n) {
          return ("0" + n).slice(-2);
        };
        COLUMNS.forEach(function (oCol) {
          var k = oCol.key;
          var v = oRow[k];
          if (v === null || v === undefined) {
            v = "";
          }
          if (oCol.type === "date") {
            var m = /\/Date\((-?\d+)\)\//.exec(v);
            if (m) {
              var d = new Date(parseInt(m[1], 10));
              oOut[k] =
                p(d.getUTCDate()) + "." + p(d.getUTCMonth() + 1) + "." + d.getUTCFullYear();
              oOut[k + "_sort"] =
                d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate());
            } else {
              oOut[k] = "";
              oOut[k + "_sort"] = "";
            }
          } else if (oCol.type === "time") {
            var t = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(v);
            oOut[k] = t ? p(t[1] || 0) + ":" + p(t[2] || 0) + ":" + p(t[3] || 0) : v;
          } else if (oCol.type === "qty" || oCol.type === "amount") {
            oOut[k] = v === "" || isNaN(v) ? "" : Number(v);
          } else if (k === "Shkzg") {
            oOut[k] = DEBIT_CREDIT[v] || v;
          } else if (BLANK_IF_ZERO.indexOf(k) !== -1 && /^0*$/.test(v)) {
            oOut[k] = "";
          } else {
            oOut[k] = v;
          }
        });
        return oOut;
      },

      /** Exports the loaded rows to an Excel file. */
      onExport: function () {
        var aRows = this._aAllItems || [];
        if (!aRows.length) {
          MessageToast.show("No data to export.");
          return;
        }
        // Export only the columns currently visible (per Column Settings / Layout)
        var aVisibleKeys = this._getVisibleColumnKeys();
        var aCols = COLUMNS.filter(function (o) {
          return aVisibleKeys.indexOf(o.key) !== -1;
        }).map(function (o) {
          var bNum = o.type === "qty" || o.type === "amount";
          return {
            label: o.label,
            property: o.key,
            type: bNum ? "Number" : "String",
            scale: bNum ? (o.type === "amount" ? 2 : 3) : undefined,
          };
        });
        // File name: Material_Document_List_DD-MM-YYYY_HH-mm-ss_Page<N>.xlsx
        var p = function (n) {
          return ("0" + n).slice(-2);
        };
        var d = new Date();
        var sFileName =
          "Material_Document_List_" +
          p(d.getDate()) + "-" + p(d.getMonth() + 1) + "-" + d.getFullYear() + "_" +
          p(d.getHours()) + "-" + p(d.getMinutes()) + "-" + p(d.getSeconds()) +
          "_Page" + ((this._iPage || 0) + 1) +
          ".xlsx";
        sap.ui.require(["sap/ui/export/Spreadsheet"], function (Spreadsheet) {
          new Spreadsheet({
            workbook: { columns: aCols, context: { sheetName: "Material Documents" } },
            dataSource: aRows,
            fileName: sFileName,
          })
            .build()
            .finally(function () {
              MessageToast.show("Excel export complete.");
            });
        });
      },

      // ─────────────────────────────────────────────────────────────
      // TABLE LAYOUTS (Column Settings + saved Layouts)
      // GET  /api/layout?applicationId=&employeeId=     -> list user's layouts
      // POST /api/layout                                -> save a new layout
      // PUT  /api/layout/:appId/:employeeId/:layoutName -> update a layout
      // ─────────────────────────────────────────────────────────────

      /** Headers required by the layout API. */
      _layoutHeaders: function () {
        var oCookies = this._parseCookies();
        return Object.assign({}, ngrokHeaders, {
          "x-rk-empid": oCookies["employeeId"],
          "x-rk-sesid": oCookies["sessionId"],
          "x-rk-appid": LAYOUT_APP_ID,
        });
      },

      /** Keys of the table columns currently visible, in display order. */
      _getVisibleColumnKeys: function () {
        var oTable = this.byId("gmTable");
        return oTable
          ? oTable
              .getColumns()
              .filter(function (oCol) {
                return oCol.getVisible();
              })
              .map(function (oCol) {
                return oCol.data("key");
              })
          : [];
      },

      /** GET: fetches the user's saved layouts for this app. */
      _loadLayouts: function () {
        var oCookies = this._parseCookies();
        var that = this;
        this._aLayouts = [];

        $.ajax({
          url:
            Base_url +
            "/api/layout?" +
            $.param({
              applicationId: LAYOUT_APP_ID,
              employeeId: oCookies["employeeId"],
            }),
          method: "GET",
          headers: this._layoutHeaders(),
          success: function (oResp) {
            var aRows = Array.isArray(oResp)
              ? oResp
              : (oResp &&
                  (oResp.values || oResp.results || oResp.result || oResp.data)) ||
                [];
            that._aLayouts = aRows
              .map(function (o) {
                return {
                  name: o.layoutName || o.LayoutName || "",
                  isDefault: (o.isDefault || o.IsDefault) === "X",
                  columns: o.columns || o.Columns || "",
                };
              })
              .filter(function (o) {
                return !!o.name;
              });
            that._applyDefaultLayout();
          },
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load saved layouts.");
          },
        });
      },

      /** Applies the user's default layout once (on start-up). */
      _applyDefaultLayout: function () {
        if (this._bDefaultApplied) {
          return;
        }
        var oDefault = (this._aLayouts || []).filter(function (o) {
          return o.isDefault;
        })[0];
        if (oDefault && oDefault.columns) {
          this._bDefaultApplied = true;
          this._applyLayoutColumns(oDefault.columns, oDefault.name);
        }
      },

      /** Shows only the columns named in the comma-separated key string. */
      _applyLayoutColumns: function (sColumns, sLayoutName) {
        var aKeys = String(sColumns || "")
          .split(",")
          .map(function (k) {
            return k.trim().toLowerCase();
          })
          .filter(Boolean);
        var aCols = this.byId("gmTable").getColumns();
        var bAny = aCols.some(function (oCol) {
          return aKeys.indexOf(oCol.data("key").toLowerCase()) !== -1;
        });
        if (!bAny) {
          return;
        }
        aCols.forEach(function (oCol) {
          oCol.setVisible(aKeys.indexOf(oCol.data("key").toLowerCase()) !== -1);
        });
        this.getView()
          .getModel("gmModel")
          .setProperty("/layoutName", sLayoutName || "");
      },

      /** Popup listing every column; ticked ones are visible. */
      onColumnSettings: function () {
        var that = this;
        var oTable = this.byId("gmTable");
        var oList = new List({
          mode: "MultiSelect",
          includeItemInSelection: true,
          selectionChange: function () {
            syncSelectAll();
          },
        });
        oTable.getColumns().forEach(function (oCol) {
          oList.addItem(
            new StandardListItem({
              title: oCol.getLabel().getText(),
              selected: oCol.getVisible(),
            }).data("key", oCol.data("key")),
          );
        });

        // "Select All": ticked when every column is selected, partly ticked
        // when only some are; ticking/unticking selects/clears all columns.
        var oSelectAll = new CheckBox({
          text: "Select All",
          select: function (oEvt) {
            var bSel = oEvt.getParameter("selected");
            oList.getItems().forEach(function (o) {
              o.setSelected(bSel);
            });
            syncSelectAll();
          },
        }).addStyleClass("sapUiSmallMarginBegin");
        var syncSelectAll = function () {
          var aItems = oList.getItems();
          var iSel = aItems.filter(function (o) {
            return o.getSelected();
          }).length;
          oSelectAll.setSelected(iSel > 0);
          oSelectAll.setPartiallySelected(iSel > 0 && iSel < aItems.length);
        };
        syncSelectAll();

        var oDialog = new Dialog({
          title: "Column Settings",
          contentWidth: "22rem",
          contentHeight: "26rem",
          content: [oSelectAll, oList],
          beginButton: new Button({
            text: "Apply",
            type: "Emphasized",
            press: function () {
              var aVisible = oList
                .getItems()
                .filter(function (o) {
                  return o.getSelected();
                })
                .map(function (o) {
                  return o.data("key");
                });
              if (!aVisible.length) {
                MessageToast.show("Select at least one column.");
                return;
              }
              oTable.getColumns().forEach(function (oCol) {
                oCol.setVisible(aVisible.indexOf(oCol.data("key")) !== -1);
              });
              oDialog.close();
              that._askLayoutName(aVisible);
            },
          }),
          endButton: new Button({
            text: "Cancel",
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

      /**
       * Asks for a layout name to save the column choice. Save stores it
       * (updates it if the name already exists); Cancel keeps the change
       * for this session only.
       */
      _askLayoutName: function (aVisible) {
        var that = this;
        var sCurrent =
          this.getView().getModel("gmModel").getProperty("/layoutName") || "";
        var oHint = new Text({ text: "" }).addStyleClass("sapUiTinyMarginTop");
        var updateHint = function (sName) {
          var bExists = (that._aLayouts || []).some(function (o) {
            return o.name.toLowerCase() === sName.trim().toLowerCase();
          });
          oHint.setText(
            bExists ? "A layout with this name exists. It will be updated." : "",
          );
          oSave.setText(bExists ? "Update" : "Save");
          oSave.setEnabled(!!sName.trim());
        };
        var oInput = new Input({
          width: "100%",
          placeholder: "Layout name",
          value: sCurrent,
          maxLength: 40,
          liveChange: function (oEvt) {
            updateHint(oEvt.getParameter("value"));
          },
        });
        var oDefault = new CheckBox({ text: "Set as default layout" });
        var oSave = new Button({
          text: "Save",
          type: "Emphasized",
          enabled: false,
          press: function () {
            that._saveLayout(
              oInput.getValue().trim(),
              oDefault.getSelected(),
              aVisible,
            );
            oDialog.close();
          },
        });
        var oDialog = new Dialog({
          title: "Save Layout",
          contentWidth: "22rem",
          content: [
            new VBox({
              items: [new Label({ text: "Layout name" }), oInput, oHint, oDefault],
            }).addStyleClass("sapUiSmallMargin"),
          ],
          beginButton: oSave,
          endButton: new Button({
            text: "Cancel",
            press: function () {
              oDialog.close();
            },
          }),
          afterClose: function () {
            oDialog.destroy();
          },
        });
        oDialog.open();
        updateHint(sCurrent);
      },

      /**
       * Saves a layout: POST when the name is new, PUT (update) when a layout
       * with that name already exists for this user.
       */
      _saveLayout: function (sName, bDefault, aVisible) {
        var oExisting = (this._aLayouts || []).filter(function (o) {
          return o.name.toLowerCase() === sName.toLowerCase();
        })[0];
        this._sendLayout(
          {
            name: oExisting ? oExisting.name : sName,
            columns: aVisible.join(","),
            isDefault: bDefault || (oExisting && oExisting.isDefault),
          },
          !!oExisting,
          oExisting
            ? "Layout '" + oExisting.name + "' updated."
            : "Layout '" + sName + "' saved.",
        );
      },

      /** PUT: sets (isDefault "X") or clears (isDefault "") a layout's default flag. */
      _setLayoutDefault: function (oLayout, bDefault) {
        this._sendLayout(
          { name: oLayout.name, columns: oLayout.columns, isDefault: bDefault },
          true,
          bDefault
            ? "'" + oLayout.name + "' is now the default layout."
            : "'" + oLayout.name + "' is no longer the default layout.",
        );
      },

      /** Sends a layout to the API (POST = create, PUT = update). */
      _sendLayout: function (oLayout, bUpdate, sSuccessMsg) {
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"];
        var that = this;

        this.getView().setBusy(true);
        $.ajax({
          url: bUpdate
            ? Base_url +
              "/api/layout/" +
              encodeURIComponent(LAYOUT_APP_ID) +
              "/" +
              encodeURIComponent(sEmpId) +
              "/" +
              encodeURIComponent(oLayout.name)
            : Base_url + "/api/layout",
          method: bUpdate ? "PUT" : "POST",
          contentType: "application/json",
          headers: this._layoutHeaders(),
          data: JSON.stringify({
            applicationId: LAYOUT_APP_ID,
            employeeId: sEmpId,
            layoutName: oLayout.name,
            isDefault: oLayout.isDefault ? "X" : "",
            columns: oLayout.columns,
            sessionId: oCookies["sessionId"],
          }),
          success: function () {
            that.getView()
              .getModel("gmModel")
              .setProperty("/layoutName", oLayout.name);
            MessageToast.show(sSuccessMsg);
            that._loadLayouts();
          },
          error: function (oXHR) {
            sapShowError(
              oXHR,
              bUpdate
                ? "Could not update layout. Please try again."
                : "Could not save layout. Please try again.",
            );
          },
          complete: function () {
            that.getView().setBusy(false);
          },
        });
      },

      /** Popup to pick a saved layout, apply it, and set or clear its default flag. */
      onLayouts: function () {
        var that = this;
        var aLayouts = this._aLayouts || [];
        if (!aLayouts.length) {
          MessageToast.show("No saved layouts found. Use Column Settings to create one.");
          return;
        }
        var oMakeDefault = new CheckBox({
          text: "Set as default layout",
        }).addStyleClass("sapUiSmallMarginBegin");

        // The checkbox mirrors the selected layout's default flag
        var oList = new List({
          mode: "SingleSelectLeft",
          includeItemInSelection: true,
          selectionChange: function () {
            var oSel = oList.getSelectedItem();
            var oLayout = oSel && aLayouts[oList.indexOfItem(oSel)];
            oMakeDefault.setSelected(!!(oLayout && oLayout.isDefault));
          },
        });
        aLayouts.forEach(function (o) {
          var oItem = new ObjectListItem({ title: o.name });
          if (o.isDefault) {
            oItem.setFirstStatus(
              new ObjectStatus({ text: "Default", state: "Success" }),
            );
          }
          oList.addItem(oItem);
        });

        // Pre-select the layout currently applied (or else the default one)
        var sCurrent =
          this.getView().getModel("gmModel").getProperty("/layoutName") || "";
        var iPre = aLayouts.findIndex(function (o) {
          return o.name === sCurrent;
        });
        if (iPre === -1) {
          iPre = aLayouts.findIndex(function (o) {
            return o.isDefault;
          });
        }
        if (iPre !== -1) {
          oList.getItems()[iPre].setSelected(true);
          oMakeDefault.setSelected(aLayouts[iPre].isDefault);
        }

        var oDialog = new Dialog({
          title: "Layouts",
          contentWidth: "24rem",
          content: [oList, oMakeDefault],
          beginButton: new Button({
            text: "Apply",
            type: "Emphasized",
            press: function () {
              var oSel = oList.getSelectedItem();
              if (!oSel) {
                MessageToast.show("Select a layout.");
                return;
              }
              var oLayout = aLayouts[oList.indexOfItem(oSel)];
              if (!oLayout.columns) {
                MessageToast.show("This layout has no saved columns.");
                return;
              }
              that._applyLayoutColumns(oLayout.columns, oLayout.name);
              // Only call the API when the default flag actually changes:
              // ticked on a non-default -> PUT isDefault "X";
              // unticked on the default -> PUT isDefault "".
              var bDefault = oMakeDefault.getSelected();
              if (bDefault !== oLayout.isDefault) {
                that._setLayoutDefault(oLayout, bDefault);
              }
              oDialog.close();
            },
          }),
          endButton: new Button({
            text: "Cancel",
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

      onClearFilters: function () {
        this.getView()
          .getModel("filterModel")
          .setData(Object.assign({}, EMPTY_FILTERS));
      },

      // ─────────────────────────────────────────────────────────────
      // VALUE HELP (F4)
      // GET /api/f4/material_doc_list/<helpId>?empid=&sesid=&plant=
      // ─────────────────────────────────────────────────────────────

      _f4Url: function (sHelpId, oExtra) {
        var oCookies = this._parseCookies();
        return (
          Base_url +
          "/api/f4/" +
          F4_APP_ID +
          "/" +
          encodeURIComponent(sHelpId) +
          "?" +
          $.param(
            Object.assign(
              {
                empid: oCookies["employeeId"],
                sesid: oCookies["sessionId"],
                plant: oCookies["plant"],
              },
              oExtra || {},
            ),
          )
        );
      },

      /** Normalises the F4 response to { items: [{key, text, info}], hasMore }. */
      _readF4Response: function (oResponse) {
        var aRaw = Array.isArray(oResponse)
          ? oResponse
          : (oResponse &&
              (oResponse.values || oResponse.results || oResponse.data)) ||
            [];
        return {
          items: aRaw.map(function (oItem) {
            return {
              key: String(oItem.key),
              text: oItem.text || "",
              info: oItem.info || "",
            };
          }),
          hasMore: !!(oResponse && oResponse.has_more),
        };
      },

      onValueHelp: function (oEvt) {
        var oInput = oEvt.getSource();
        var sField = oInput.data("field");
        this._openValueHelp(sField, F4_FIELDS[sField]);
      },

      _openValueHelp: function (sField, oConfig) {
        var oFilterModel = this.getView().getModel("filterModel");
        sapValueHelp({
          view: this.getView(),
          title: "Select " + oConfig.label,
          request: sapF4Request(this._f4Url(oConfig.helpId)),
          onSelect: function (oItem) {
            oFilterModel.setProperty("/" + sField, oItem.key);
          },
          onClear: function () {
            oFilterModel.setProperty("/" + sField, "");
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // SESSION GUARD
      // ─────────────────────────────────────────────────────────────

      /**
       * Checks every 20 seconds whether the session cookies still exist and
       * still belong to the same user/session that was active at start:
       * - Missing cookies -> session expired, redirect to login.
       * - Different employeeId -> another user logged in, redirect to login.
       * - Same employeeId but different sessionId -> prompt to refresh.
       */
      _startSessionCheck: function () {
        var that = this;
        var oInit = this._parseCookies();
        var sInitEmployeeId = oInit["employeeId"] || "";
        var sInitSessionId = oInit["sessionId"] || "";

        this._oSessionCheckTimer = setInterval(function () {
          if (that._bSessionDialogOpen) {
            return;
          }

          var oCookies = that._parseCookies();
          var sEmployeeId = oCookies["employeeId"] || "";
          var sSessionId = oCookies["sessionId"] || "";

          var bExpired = !sEmployeeId || !sSessionId;
          var bUserChanged = !bExpired && sEmployeeId !== sInitEmployeeId;
          var bSessionChanged =
            !bExpired && !bUserChanged && sSessionId !== sInitSessionId;

          if (bExpired || bUserChanged || bSessionChanged) {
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
       * present. Otherwise hides the view and shows the "Unauthorized" dialog.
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
        var bAuthorized = aAppIds.indexOf("material_doc_list") !== -1;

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
