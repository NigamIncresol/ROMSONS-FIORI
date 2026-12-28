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
    "sap/m/Input",
    "sap/m/DateRangeSelection",
    "sap/ui/core/format/DateFormat",
    "sap/m/Label",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/SearchField",
    "sap/m/VBox",
    "sap/m/Column",
    "sap/m/ColumnListItem",
    "sap/ui/table/Column",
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
    MessageToast,
    MessageBox,
    Input,
    DateRangeSelection,
    DateFormat,
    Label,
    List,
    StandardListItem,
    SearchField,
    VBox,
    Column,
    ColumnListItem,
    UiColumn,
    ObjectListItem,
    ObjectStatus,
    CheckBox,
  ) {
    "use strict";

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    //Localhost Urls
    const Login_Url = "http://localhost:9000/index.html";

    //Internal Urls
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";

    // Production URLs
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";

    // Selection criteria shown in the start-up popup
    const F4_FIELDS = [
      { key: "plant", label: "Plant", path: "plants", required: true },
      { key: "dateRange", label: "Shift Date Range", dateRange: true },
      {
        key: "order",
        label: "Order",
        path: "orders_with_confirmations",
        required: true,
        paged: true,
      },
      { key: "house", label: "House ID", path: "houses" },
      { key: "department", label: "Department", path: "operator_departments" },
    ];

    const PAGE_SIZE = 50;

    // Result table columns (UserEmpid and Sesid are intentionally not shown)
    const COLUMNS = [
      { key: "Werks", label: "Plant", width: "5rem" },
      { key: "HouseId", label: "House ID", width: "5rem" },
      { key: "HouseDesc", label: "House", width: "10rem" },
      { key: "Department", label: "Department", width: "7rem" },
      { key: "DepartmentDesc", label: "Department Description", width: "12rem" },
      { key: "Aufnr", label: "Order", width: "8rem" },
      { key: "Charg", label: "Batch", width: "8rem" },
      { key: "ShiftDate", label: "Shift Date", width: "7rem" },
      { key: "ShiftId", label: "Shift", width: "4rem" },
      { key: "Empid", label: "Employee ID", width: "8rem" },
      { key: "Matnr", label: "Material", width: "8rem" },
      { key: "Maktx", label: "Material Description", width: "14rem" },
      { key: "Vornr", label: "Operation", width: "5rem" },
      { key: "Ltxa1", label: "Operation Description", width: "13rem" },
      { key: "Meins", label: "UoM", width: "4rem" },
      { key: "TargetQty", label: "Target Qty", width: "6rem" },
      { key: "AchievedQty", label: "Achieved Qty", width: "6rem" },
      { key: "Efficiency", label: "Efficiency %", width: "6rem" },
      { key: "ReworkQty", label: "Rework Qty", width: "6rem" },
      { key: "SampleQty", label: "Sample Qty", width: "6rem" },
      { key: "YieldQty", label: "Yield Qty", width: "6rem" },
    ];

    // Converted to numbers so the table sorts and filters them numerically
    const NUM_KEYS = ["TargetQty", "AchievedQty", "Efficiency", "ReworkQty", "SampleQty", "YieldQty"];

    const LAYOUT_APP_ID = "operator_performance_report";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "operator_perf",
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

    return Controller.extend("operatorperformancereport.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "operatorperformancereport/images/logoNew.svg",
            );
            this.byId("logoImage").setSrc(sImageUrl);
          }.bind(this),
        );

        this.getView().setModel(
          new JSONModel({
            employeeId: "",
            plant: "",
            quickSearch: "",
            filterMaterial: "",
            filterLoc: "",
          }),
          "appModel",
        );

        this.getView().setModel(
          new JSONModel({
            items: [],
            hasResults: false,
            hasMore: false,
            layoutName: "Standard",
            hasActiveFilters: false,
            activeFiltersText: "",
          }),
          "perfModel",
        );
        this.getView().getModel("perfModel").setSizeLimit(100000);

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
              this._oCriteria = {};
              this._loadLayouts();
            }
          }.bind(this),
          300,
        );
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      /** Loads the first page for the criteria chosen in the popup. */
      _loadReport: function () {
        var oC = this._oCriteria || {};
        var aApplied = F4_FIELDS.filter(function (o) {
          return o.dateRange ? oC.fromDate : (oC[o.key] || "").trim();
        }).map(function (o) {
          return o.dateRange
            ? o.label + ": " + oC.fromDate + " to " + (oC.toDate || oC.fromDate)
            : o.label + ": " + oC[o.key].trim();
        });
        this.getView()
          .getModel("perfModel")
          .setProperty(
            "/appliedCriteria",
            "Applied Filters: " + aApplied.join("  |  "),
          );
        this._aAllItems = [];
        this._iSkip = 0;
        this._fetchPage();
      },

      onLoadMore: function () {
        this._fetchPage();
      },

      _fetchPage: function () {
        var oC = this._oCriteria || {};
        var oCookies = this._parseCookies();
        var oParams = {
          plant: oC.plant,
          fromDate: this._toIso(oC.fromDate),
          toDate: this._toIso(oC.toDate),
          order: oC.order,
          houseId: oC.house,
          department: oC.department,
          employeeId: oCookies["employeeId"],
          sessionId: oCookies["sessionId"],
          top: PAGE_SIZE,
          skip: this._iSkip,
        };
        Object.keys(oParams).forEach(function (k) {
          if (oParams[k] === undefined || oParams[k] === "") {
            delete oParams[k];
          }
        });

        this.byId("dynamicPage").setBusy(true);

        $.ajax({
          url: Base_url + "/api/report/operatorperformance?" + $.param(oParams),
          method: "GET",
          headers: ngrokHeaders,
          success: function (oResponse) {
            var aRows = Array.isArray(oResponse)
              ? oResponse
              : oResponse.values ||
                oResponse.results ||
                oResponse.result ||
                oResponse.data ||
                [];
            this._aAllItems = this._aAllItems.concat(
              aRows.map(this._formatRow),
            );
            this._iSkip += aRows.length;
            var bMore =
              oResponse.has_more !== undefined
                ? !!oResponse.has_more
                : aRows.length === PAGE_SIZE;
            this.getView().getModel("perfModel").setProperty("/hasMore", bMore);
            this.getView()
              .getModel("perfModel")
              .setProperty("/hasResults", true);
            this._buildTable();
            this._applyAllFilters();
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load operator performance report. Please try again.");
          },
          complete: function () {
            this.byId("dynamicPage").setBusy(false);
          }.bind(this),
        });
      },

      /** Builds the table columns from the fixed COLUMNS definition. */
      _buildTable: function () {
        var oTable = this.byId("perfTable");
        if (!oTable || oTable.getColumns().length) {
          return;
        }
        COLUMNS.forEach(function (oCol) {
          var oUiCol = new UiColumn({
              width: oCol.width || "7rem",
              label: new Text({ text: oCol.label, wrapping: true }),
              template: new Text({
                text: "{perfModel>" + oCol.key + "}",
                wrapping: false,
              }),
              sortProperty: oCol.key,
              filterProperty: oCol.key,
              autoResizable: true,
            });
          oUiCol.data("key", oCol.key);
          oTable.addColumn(oUiCol);
        });
        this._applyDefaultLayout();
      },

      /** Fetches the user's saved layouts for this app. */
      _loadLayouts: function () {
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"];
        var that = this;
        this._aLayouts = [];

        $.ajax({
          url:
            Base_url +
            "/api/layout?" +
            $.param({ applicationId: LAYOUT_APP_ID, employeeId: sEmpId }),
          method: "GET",
          headers: Object.assign({}, ngrokHeaders, {
            "x-rk-empid": sEmpId,
            "x-rk-sesid": oCookies["sessionId"],
            "x-rk-appid": LAYOUT_APP_ID,
          }),
          success: function (oResp) {
            var aRows = Array.isArray(oResp)
              ? oResp
              : oResp.values || oResp.results || oResp.result || oResp.data || [];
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

      /** PUTs the layout back with isDefault "X" (set) or "" (unset) to change its default flag. */
      _makeLayoutDefault: function (oLayout, bDefault) {
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"];
        var sSesId = oCookies["sessionId"];
        var that = this;

        this.getView().setBusy(true);
        $.ajax({
          url:
            Base_url +
            "/api/layout/" +
            encodeURIComponent(LAYOUT_APP_ID) +
            "/" +
            encodeURIComponent(sEmpId) +
            "/" +
            encodeURIComponent(oLayout.name),
          method: "PUT",
          contentType: "application/json",
          headers: Object.assign({}, ngrokHeaders, {
            "x-rk-empid": sEmpId,
            "x-rk-sesid": sSesId,
            "x-rk-appid": LAYOUT_APP_ID,
          }),
          data: JSON.stringify({
            applicationId: LAYOUT_APP_ID,
            employeeId: sEmpId,
            layoutName: oLayout.name,
            isDefault: bDefault ? "X" : "",
            columns: oLayout.columns,
            sessionId: sSesId,
          }),
          success: function () {
            MessageToast.show(
              bDefault
                ? "'" + oLayout.name + "' is now the default layout."
                : "'" + oLayout.name + "' is no longer the default layout.",
            );
            that._loadLayouts();
          },
          error: function (oXHR) {
            sapShowError(oXHR, "Could not update default layout. Please try again.");
          },
          complete: function () {
            that.getView().setBusy(false);
          },
        });
      },

      _setLayoutName: function (sName) {
        this.getView().getModel("perfModel").setProperty("/layoutName", sName);
      },

      /** Applies the default layout once both layouts and the table exist. */
      _applyDefaultLayout: function () {
        var oTable = this.byId("perfTable");
        if (this._bDefaultApplied || !oTable || !oTable.getColumns().length) {
          return;
        }
        var oDefault = (this._aLayouts || []).filter(function (o) {
          return o.isDefault;
        })[0];
        if (oDefault) {
          this._bDefaultApplied = true;
          this._applyLayoutColumns(oDefault.columns);
          this._setLayoutName(oDefault.name);
        }
      },

      /** Shows only the columns named in the comma-separated string. */
      _applyLayoutColumns: function (sColumns) {
        var aKeys = String(sColumns || "")
          .split(",")
          .map(function (k) {
            return k.trim().toLowerCase();
          })
          .filter(Boolean);
        var aCols = this.byId("perfTable").getColumns();
        var bAny = aCols.some(function (oCol) {
          return aKeys.indexOf(oCol.data("key").toLowerCase()) !== -1;
        });
        if (!bAny) {
          return;
        }
        aCols.forEach(function (oCol) {
          oCol.setVisible(aKeys.indexOf(oCol.data("key").toLowerCase()) !== -1);
        });
      },

      /** Popup to pick a saved layout and apply it to the table columns. */
      onLayouts: function () {
        var that = this;
        var oTable = this.byId("perfTable");
        var aLayouts = this._aLayouts || [];
        if (!oTable || !oTable.getColumns().length) {
          MessageToast.show("Load the report first.");
          return;
        }
        if (!aLayouts.length) {
          MessageToast.show("No saved layouts found.");
          return;
        }
        var oList = new List({
          mode: "SingleSelectLeft",
          includeItemInSelection: true,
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

        var oMakeDefault = new CheckBox({
          text: "Make selected layout default",
        }).addStyleClass("sapUiSmallMarginBegin");
        oList.attachSelectionChange(function () {
          var oSel = oList.getSelectedItem();
          oMakeDefault.setSelected(
            !!oSel && !!aLayouts[oList.indexOfItem(oSel)].isDefault,
          );
        });

        var oDialog = new Dialog({
          title: "Layouts",
          contentWidth: "22rem",
          content: [oList, oMakeDefault],
          afterOpen: function () {
            oList.removeSelections(true);
          },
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
              that._applyLayoutColumns(oLayout.columns);
              that._setLayoutName(oLayout.name);
              if (oMakeDefault.getSelected() !== !!oLayout.isDefault) {
                that._makeLayoutDefault(oLayout, oMakeDefault.getSelected());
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

      /** Opens a panel listing all table columns; visible ones are ticked. */
      onColumnSettings: function () {
        var that = this;
        var oTable = this.byId("perfTable");
        if (!oTable || !oTable.getColumns().length) {
          MessageToast.show("No columns to configure yet.");
          return;
        }
        var oList = new List({ mode: "MultiSelect", includeItemInSelection: true });
        oTable.getColumns().forEach(function (oCol) {
          oList.addItem(
            new StandardListItem({
              title: oCol.getLabel().getText(),
              selected: oCol.getVisible(),
            }).data("key", oCol.data("key")),
          );
        });

        var oSelectAll = new CheckBox({
          text: "Select All",
          selected: oList.getItems().every(function (o) {
            return o.getSelected();
          }),
          select: function (oEvt) {
            var b = oEvt.getParameter("selected");
            oList.getItems().forEach(function (o) {
              o.setSelected(b);
            });
          },
        }).addStyleClass("sapUiSmallMarginBegin");
        oList.attachSelectionChange(function () {
          oSelectAll.setSelected(
            oList.getItems().every(function (o) {
              return o.getSelected();
            }),
          );
        });

        var oDialog = new Dialog({
          title: "Column Settings",
          contentWidth: "22rem",
          contentHeight: "24rem",
          content: [oSelectAll, oList],
          beginButton: new Button({
            text: "Apply",
            type: "Emphasized",
            press: function () {
              var aVisible = [];
              oList.getItems().forEach(function (oItem) {
                var sKey = oItem.data("key");
                var bSel = oItem.getSelected();
                oTable.getColumns().forEach(function (oCol) {
                  if (oCol.data("key") === sKey) {
                    oCol.setVisible(bSel);
                  }
                });
                if (bSel) {
                  aVisible.push(sKey);
                }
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

      /** POSTs the layout (name, default flag, visible columns) to the layout API. */
      _saveLayout: function (sName, bDefault, aVisible) {
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"];
        var sSesId = oCookies["sessionId"];
        var that = this;

        this.getView().setBusy(true);
        $.ajax({
          url: Base_url + "/api/layout",
          method: "POST",
          contentType: "application/json",
          headers: Object.assign({}, ngrokHeaders, {
            "x-rk-empid": sEmpId,
            "x-rk-sesid": sSesId,
            "x-rk-appid": LAYOUT_APP_ID,
          }),
          data: JSON.stringify({
            applicationId: LAYOUT_APP_ID,
            employeeId: sEmpId,
            layoutName: sName,
            isDefault: bDefault ? "X" : "",
            columns: aVisible.join(","),
            sessionId: sSesId,
          }),
          success: function () {
            MessageToast.show("Layout '" + sName + "' saved.");
            that._setLayoutName(sName);
            that._loadLayouts();
          },
          error: function (oXHR) {
            sapShowError(oXHR, "Could not save layout. Please try again.");
          },
          complete: function () {
            that.getView().setBusy(false);
          },
        });
      },

      /** Asks for a layout name; Save logs the visible columns, Cancel keeps the change local. */
      _askLayoutName: function (aVisible) {
        var oInput = new Input({
          width: "100%",
          placeholder: "Layout name",
          liveChange: function (oEvt) {
            oSave.setEnabled(!!oEvt.getParameter("value").trim());
          },
        });
        var oDefault = new CheckBox({ text: "Set as default layout" });
        var that = this;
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
          contentWidth: "20rem",
          content: [
            new VBox({
              items: [new Label({ text: "Layout name" }), oInput, oDefault],
            }).addStyleClass(
              "sapUiSmallMargin",
            ),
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
      },

      /** Exports the rows currently shown in the table to an Excel file. */
      onExport: function () {
        var aRows =
          (this.byId("perfTable").getBinding("rows").getContexts(0, 100000) || []).map(
            function (oCtx) {
              return oCtx.getObject();
            },
          );
        if (!aRows.length) {
          MessageToast.show("No data to export.");
          return;
        }
        var oNum =
          /^(TargetQty|AchievedQty|Efficiency|ReworkQty|SampleQty|YieldQty)$/;
        var aHidden = this.byId("perfTable")
          .getColumns()
          .filter(function (oCol) {
            return !oCol.getVisible();
          })
          .map(function (oCol) {
            return oCol.data("key");
          });
        var aCols = COLUMNS.filter(function (o) {
          return aHidden.indexOf(o.key) === -1;
        }).map(function (o) {
          return {
            label: o.label,
            property: o.key,
            type: oNum.test(o.key) ? "Number" : "String",
            scale: oNum.test(o.key) ? 2 : undefined,
          };
        });
        sap.ui.require(["sap/ui/export/Spreadsheet"], function (Spreadsheet) {
          new Spreadsheet({
            workbook: {
              columns: aCols,
              context: { sheetName: "Operator Performance" },
            },
            dataSource: aRows,
            fileName: "Operator_Performance_Report.xlsx",
          })
            .build()
            .finally(function () {
              MessageToast.show("Excel export complete.");
            });
        });
      },

      /** Converts OData /Date(ms)/ values to DD.MM.YYYY. */
      _formatRow: function (oRow) {
        var m = /\/Date\((-?\d+)\)\//.exec(oRow.ShiftDate || "");
        if (m) {
          var d = new Date(parseInt(m[1], 10));
          var p = function (n) {
            return ("0" + n).slice(-2);
          };
          oRow.ShiftDate =
            p(d.getUTCDate()) +
            "." +
            p(d.getUTCMonth() + 1) +
            "." +
            d.getUTCFullYear();
        }
        NUM_KEYS.forEach(function (k) {
          if (oRow[k] !== undefined && oRow[k] !== "") {
            oRow[k] = Number(oRow[k]);
          }
        });
        return oRow;
      },

      // ─────────────────────────────────────────────────────────────
      // START-UP CRITERIA POPUP (with F4 value helps)
      // ─────────────────────────────────────────────────────────────

      _f4Url: function (sPath, oExtra) {
        var oCookies = this._parseCookies();
        return (
          Base_url +
          "/api/f4/operator_perf/" +
          sPath +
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

      /** Selection criteria live in the page header (see View1.view.xml). */
      _fieldOf: function (oEvt) {
        var sKey = oEvt.getSource().data("field");
        return F4_FIELDS.filter(function (o) {
          return o.key === sKey;
        })[0];
      },

      onCriteriaChange: function (oEvt) {
        this._oCriteria[this._fieldOf(oEvt).key] = oEvt.getParameter("value");
      },

      onDateRangeChange: function (oEvt) {
        var oSrc = oEvt.getSource();
        var oFrom = oSrc.getDateValue();
        var oTo = oSrc.getSecondDateValue();
        var oFmt = DateFormat.getDateInstance({ pattern: "yyyy-MM-dd" });
        this._oCriteria.fromDate = oFrom ? oFmt.format(oFrom) : "";
        this._oCriteria.toDate = oTo ? oFmt.format(oTo) : "";
      },

      onValueHelp: function (oEvt) {
        this._openValueHelp(this._fieldOf(oEvt), oEvt.getSource());
      },

      onFind: function () {
        var oC = this._oCriteria;
        var aMissing = F4_FIELDS.filter(function (o) {
          return o.required && !(oC[o.key] || "").trim();
        });
        if (aMissing.length) {
          MessageToast.show(
            "Please fill: " +
              aMissing
                .map(function (o) {
                  return o.label;
                })
                .join(", "),
          );
          return;
        }
        this._loadReport();
      },

      _openValueHelp: function (oField, oInput) {
        var that = this;
        sapValueHelp({
          view: this.getView(),
          title: oField.label,
          request: sapF4Request(this._f4Url(oField.path)),
          onSelect: function (oItem) {
            oInput.setValue(oItem.key);
            that._oCriteria[oField.key] = oItem.key;
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // FILTERS
      // ─────────────────────────────────────────────────────────────

      onSearchStock: function (oEvent) {
        var sRawQuery = (oEvent.getParameter("newValue") || "").trim();
        this.getView()
          .getModel("appModel")
          .setProperty("/quickSearch", sRawQuery);
        this._applyAllFilters();
      },

      onApplyFilters: function () {
        this._applyAllFilters();
      },

      onClearFilters: function () {
        var oAppModel = this.getView().getModel("appModel");
        oAppModel.setProperty("/quickSearch", "");
        oAppModel.setProperty("/filterMaterial", "");
        oAppModel.setProperty("/filterLoc", "");

        var oSearchField = this.byId("stockSearchField");
        if (oSearchField) {
          oSearchField.setValue("");
        }
        this._applyAllFilters();
      },

      _applyAllFilters: function () {
        var oAppModel = this.getView().getModel("appModel");
        var sQuick = (
          oAppModel.getProperty("/quickSearch") || ""
        ).toUpperCase();
        var sMaterial = (
          oAppModel.getProperty("/filterMaterial") || ""
        ).toUpperCase();
        var sLoc = (oAppModel.getProperty("/filterLoc") || "").toUpperCase();

        function matches(oItem, rKey, sNeedle) {
          return Object.keys(oItem).some(function (k) {
            return (
              (!rKey || rKey.test(k)) &&
              String(oItem[k] === null ? "" : oItem[k])
                .toUpperCase()
                .indexOf(sNeedle) !== -1
            );
          });
        }

        var aFiltered = (this._aAllItems || []).filter(function (oItem) {
          return (
            (!sQuick || matches(oItem, null, sQuick)) &&
            (!sMaterial || matches(oItem, /matnr|material/i, sMaterial)) &&
            (!sLoc || matches(oItem, /lgort|loc/i, sLoc))
          );
        });

        var aActive = [];
        if (sQuick) {
          aActive.push("Search: " + sQuick);
        }
        if (sMaterial) {
          aActive.push("Material: " + sMaterial);
        }
        if (sLoc) {
          aActive.push("Storage Loc: " + sLoc);
        }

        var oModel = this.getView().getModel("perfModel");
        oModel.setProperty("/items", aFiltered);
        oModel.setProperty("/hasActiveFilters", aActive.length > 0);
        oModel.setProperty(
          "/activeFiltersText",
          "Active Filters: " + aActive.join("  |  "),
        );

        var oSearchField = this.byId("stockSearchField");
        if (oSearchField) {
          oSearchField.setValue(oAppModel.getProperty("/quickSearch"));
        }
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

        function getCookie(sName) {
          var sValue = "; " + document.cookie;
          var aParts = sValue.split("; " + sName + "=");
          if (aParts.length === 2) {
            return decodeURIComponent(aParts.pop().split(";").shift());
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
        var bAuthorized = aAppIds.indexOf("operator_perf") !== -1;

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

      /** Normalises 2025-04-01 / 20250401 / 01.04.2025 to 2025-04-01T00:00:00. */
      _toIso: function (sDate) {
        var s = (sDate || "").trim();
        if (!s) {
          return "";
        }
        if (/^\d{8}$/.test(s)) {
          s = s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8);
        } else if (/^\d{2}[./]\d{2}[./]\d{4}$/.test(s)) {
          s = s.slice(6, 10) + "-" + s.slice(3, 5) + "-" + s.slice(0, 2);
        }
        return s.indexOf("T") === -1 ? s + "T00:00:00" : s;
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
