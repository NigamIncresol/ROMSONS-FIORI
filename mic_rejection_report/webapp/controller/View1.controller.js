sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/Dialog",
    "sap/m/Popover",
    "sap/m/Button",
    "sap/m/Text",
    "sap/ui/core/HTML",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/thirdparty/jquery",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/SearchField",
    "sap/ui/table/Column",
    "sap/m/CheckBox",
    "sap/m/ObjectListItem",
    "sap/m/ObjectStatus",
    "sap/m/Input",
    "sap/m/Label",
    "sap/m/VBox",
    "sap/ui/export/Spreadsheet",
    "sap/ui/model/type/Float",
    "sap/ui/model/type/Date",
  ],
  function (
    Controller,
    JSONModel,
    Dialog,
    Popover,
    Button,
    Text,
    HTML,
    MessageToast,
    MessageBox,
    jQuery,
    List,
    StandardListItem,
    SearchField,
    Column,
    CheckBox,
    ObjectListItem,
    ObjectStatus,
    Input,
    Label,
    VBox,
    Spreadsheet,
    FloatType,
    DateType,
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

    // Must match the entry in the "appIds" cookie set by the LoginApp
    const APP_ID = "mic_rejection";

    // Selection criteria; "path" is the value help under /api/f4/mic_rejection/
    const F4_FIELDS = [
      { key: "plant", label: "Plant", path: "plants", required: true },
      { key: "inspType", label: "Inspection Type", path: "insp_types", required: true },
      { key: "material", label: "Material Code", path: "materials", paged: true },
      { key: "inspLot", label: "Inspection Lot", path: "insp_lots", paged: true },
      { key: "house", label: "House ID", path: "houses" },
      { key: "department", label: "Department", path: "departments" },
    ];
    const F4_PAGE_SIZE = 20;

    // Criteria key -> LotMicRej property name used in the report's $filter.
    // The date range is sent as "LotDate" (see _buildFilter).
    const FILTER_FIELDS = {
      plant: "Werks",
      inspType: "InspectionType",
      material: "Matnr",
      inspLot: "Prueflos",
      house: "HouseId",
      department: "Department",
    };

    // LotMicRej columns that are not plain text (key lower-cased)
    const NUMBER_COLUMNS = /^(rejqty|lotqty|unresqty|blockqty)$/;
    const DATE_COLUMNS = /^lotdate$/;
    // returned by the service but never shown or exported
    const HIDDEN_COLUMNS = /^(empid|sesid)$/;

    /** "/Date(1764547200000)/" or "2026-12-01T00:00:00" (read as UTC) -> Date */
    function toDate(vValue) {
      var aMatch = /\/Date\((-?\d+)/.exec(vValue);
      var oDate = aMatch
        ? new window.Date(Number(aMatch[1]))
        : new window.Date(
            /T[\d:.]+$/.test(vValue) ? vValue + "Z" : String(vValue),
          );
      return isNaN(oDate.getTime()) ? null : oDate;
    }

    /** Real numbers and dates, so that sorting and filtering compare properly. */
    function toTypedRow(oRow) {
      var oTyped = Object.assign({}, oRow);
      Object.keys(oTyped).forEach(function (sKey) {
        var v = oTyped[sKey];
        if (v === null || v === undefined || v === "") return;
        if (NUMBER_COLUMNS.test(sKey.toLowerCase()) && !isNaN(Number(v))) {
          oTyped[sKey] = Number(v);
        } else if (DATE_COLUMNS.test(sKey.toLowerCase())) {
          oTyped[sKey] = toDate(v);
        }
      });
      return oTyped;
    }

    const SESSION_CHECK_MS = 20000;
    const SESSION_COOKIES = [
      "employeeId",
      "sessionId",
      "plant",
      "username",
      "appIds",
    ];

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": APP_ID,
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
      var sMsg = _aSapErrQ[0];
      if (!sMsg) return;
      MessageBox.error(sMsg, {
        onClose: function () {
          _aSapErrQ.shift();
          sapShowNextError();
        },
      });
    }
    function sapShowError(oXHR, sFallback) {
      var sMsg = sapErrMsg(oXHR, sFallback);
      if (_aSapErrQ.indexOf(sMsg) !== -1) return;
      _aSapErrQ.push(sMsg);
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

    return Controller.extend("micrejectionreport.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            this.byId("logoImage").setSrc(
              sap.ui.require.toUrl("micrejectionreport/images/logoNew.svg"),
            );
          }.bind(this),
        );

        this.getView().setModel(
          new JSONModel({ employeeId: "", plant: "" }),
          "appModel",
        );
        this.getView().setModel(new JSONModel({}), "criteria");
        var oReportModel = new JSONModel({ items: [], hasResults: false });
        oReportModel.setSizeLimit(100000);
        this.getView().setModel(oReportModel, "report");

        setTimeout(
          function () {
            var oCookies = this._parseCookies();
            var oAppModel = this.getView().getModel("appModel");

            oAppModel.setProperty("/employeeId", oCookies["employeeId"] || "");
            oAppModel.setProperty("/plant", oCookies["plant"] || "");

            if (this._enforceSession()) {
              this.getView()
                .getModel("criteria")
                .setProperty("/plant", oCookies["plant"]);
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
      // REPORT
      // ─────────────────────────────────────────────────────────────

      onDateChange: function (oEvent) {
        var oControl = oEvent.getSource();
        var bValid = oEvent.getParameter("valid");
        oControl.setValueState(bValid ? "None" : "Error");
        oControl.setValueStateText("Enter a valid date range.");
      },

      /** Empties every filter; Plant goes back to the login plant. */
      onClearFilters: function () {
        this.getView()
          .getModel("criteria")
          .setData({ plant: this._parseCookies()["plant"] || "" });
        // also drops half-typed or invalid text that never reached the model
        var oDateRange = this.byId("dateRange");
        oDateRange.setValue("");
        oDateRange.setValueState("None");
        this._resetReport();
      },

      onFind: function () {
        var oCriteria = this.getView().getModel("criteria").getData();
        var aMissing = F4_FIELDS.filter(function (o) {
          return o.required && !(oCriteria[o.key] || "").trim();
        }).map(function (o) {
          return o.label;
        });
        if (this.byId("dateRange").getValueState() === "Error") {
          MessageToast.show("Enter a valid date range.");
          return;
        }
        if (!oCriteria.dateFrom || !oCriteria.dateTo) {
          aMissing.push("Date Range");
        }
        if (aMissing.length) {
          MessageToast.show("Please fill: " + aMissing.join(", "));
          return;
        }
        this._loadReport();
      },

      /** e.g. "LotDate ge datetime'...' and LotDate le datetime'...' and Matnr eq 'X'" */
      _buildFilter: function (oCriteria) {
        function toDateTime(oDate) {
          function pad(i) {
            return String(i).padStart(2, "0");
          }
          return (
            "datetime'" +
            oDate.getFullYear() +
            "-" +
            pad(oDate.getMonth() + 1) +
            "-" +
            pad(oDate.getDate()) +
            "T00:00:00'"
          );
        }

        var aParts = [];
        if (oCriteria.dateFrom && oCriteria.dateTo) {
          aParts.push(
            "LotDate ge " + toDateTime(oCriteria.dateFrom),
            "LotDate le " + toDateTime(oCriteria.dateTo),
          );
        }
        Object.keys(FILTER_FIELDS).forEach(function (sKey) {
          var sValue = (oCriteria[sKey] || "").trim();
          if (sValue) {
            aParts.push(
              FILTER_FIELDS[sKey] + " eq '" + sValue.replace(/'/g, "''") + "'",
            );
          }
        });
        return aParts.join(" and ");
      },

      _loadReport: function () {
        var oCookies = this._parseCookies();
        var oPage = this.byId("dynamicPage");
        var sFilter = this._buildFilter(
          this.getView().getModel("criteria").getData(),
        );

        this._resetReport();
        oPage.setBusy(true);

        jQuery.ajax({
          url:
            Base_url +
            "/api/report/micreport?filter=" +
            encodeURIComponent(sFilter),
          method: "GET",
          headers: Object.assign({}, ngrokHeaders, {
            "x-rk-empid": oCookies["employeeId"],
            "x-rk-sesid": oCookies["sessionId"],
          }),
          success: function (oResp) {
            var aRows = Array.isArray(oResp)
              ? oResp
              : oResp.values ||
                oResp.results ||
                oResp.result ||
                oResp.data ||
                (oResp.d && oResp.d.results) ||
                [];
            this._showReport(aRows);
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load the MIC rejection report.");
          },
          complete: function () {
            oPage.setBusy(false);
          },
        });
      },

      /** Builds the table columns from the keys of the first returned row. */
      _showReport: function (aRows) {
        var oTable = this.byId("reportTable");
        var oModel = this.getView().getModel("report");
        var aItems = aRows.map(toTypedRow);
        var oFirst = aRows[0] || {};

        oTable.destroyColumns();
        Object.keys(oFirst)
          .filter(function (sKey) {
            return (
              sKey !== "__metadata" &&
              !HIDDEN_COLUMNS.test(sKey.toLowerCase()) &&
              typeof oFirst[sKey] !== "object"
            );
          })
          .forEach(function (sKey) {
            var sHeading = sKey
              .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
              .replace(/[_-]+/g, " ")
              .replace(/^\w/, function (c) {
                return c.toUpperCase();
              });
            var sType = "string";
            var oType;
            if (NUMBER_COLUMNS.test(sKey.toLowerCase())) {
              sType = "number";
              oType = new FloatType();
            } else if (DATE_COLUMNS.test(sKey.toLowerCase())) {
              sType = "date";
              oType = new DateType({ pattern: "dd-MM-yyyy", UTC: true });
            }
            var oColumn = new Column({
              width: "9rem",
              label: new Text({ text: sHeading }),
              template: new Text({
                text: { path: "report>" + sKey, type: oType },
                wrapping: false,
              }),
              sortProperty: sKey,
              filterProperty: sKey,
              filterType: oType,
            });
            oColumn.data("key", sKey);
            oColumn.data("type", sType);
            oTable.addColumn(oColumn);
          });

        oTable.bindRows("report>/items");
        oModel.setProperty("/items", aItems);
        oModel.setProperty("/hasResults", true);
        this._applyCurrentLayout();
      },

      _resetReport: function () {
        this.getView()
          .getModel("report")
          .setData({ items: [], hasResults: false });
      },

      // ─────────────────────────────────────────────────────────────
      // VALUE HELPS
      // ─────────────────────────────────────────────────────────────

      onValueHelp: function (oEvent) {
        var sKey = oEvent.getSource().data("field");
        var oField = F4_FIELDS.find(function (o) {
          return o.key === sKey;
        });
        this._openValueHelp(oField);
      },

      _f4Url: function (sPath, oExtra) {
        var oCookies = this._parseCookies();
        var sPlant = this.getView().getModel("criteria").getProperty("/plant");
        return (
          Base_url +
          "/api/f4/mic_rejection/" +
          sPath +
          "?" +
          jQuery.param(
            Object.assign(
              {
                empid: oCookies["employeeId"],
                sesid: oCookies["sessionId"],
                plant: sPlant || oCookies["plant"],
              },
              oExtra,
            ),
          )
        );
      },

      _openValueHelp: function (oField) {
        var that = this;
        sapValueHelp({
          view: this.getView(),
          title: oField.label,
          request: sapF4Request(this._f4Url(oField.path)),
          onSelect: function (oItem) {
            that
              .getView()
              .getModel("criteria")
              .setProperty("/" + oField.key, oItem.key);
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // LAYOUTS (saved column selections)
      // ─────────────────────────────────────────────────────────────

      _layoutHeaders: function () {
        var oCookies = this._parseCookies();
        return Object.assign({}, ngrokHeaders, {
          "x-rk-empid": oCookies["employeeId"],
          "x-rk-sesid": oCookies["sessionId"],
        });
      },

      /** Fetches the user's saved layouts for this app. */
      _loadLayouts: function () {
        jQuery.ajax({
          url:
            Base_url +
            "/api/layout?" +
            jQuery.param({
              applicationId: APP_ID,
              employeeId: this._parseCookies()["employeeId"],
            }),
          method: "GET",
          headers: this._layoutHeaders(),
          success: function (oResp) {
            var aRows = Array.isArray(oResp)
              ? oResp
              : oResp.values || oResp.results || oResp.result || oResp.data || [];
            this._aLayouts = aRows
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
            // the report may already be on screen
            this._applyCurrentLayout();
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load saved layouts.");
          },
        });
      },

      /** POSTs a new layout (name, default flag, visible columns). */
      _saveLayout: function (sName, bDefault, sColumns) {
        var oCookies = this._parseCookies();
        this.getView().setBusy(true);
        jQuery.ajax({
          url: Base_url + "/api/layout",
          method: "POST",
          contentType: "application/json",
          headers: this._layoutHeaders(),
          data: JSON.stringify({
            applicationId: APP_ID,
            employeeId: oCookies["employeeId"],
            layoutName: sName,
            isDefault: bDefault ? "X" : "",
            columns: sColumns,
            sessionId: oCookies["sessionId"],
          }),
          success: function () {
            MessageToast.show("Layout '" + sName + "' saved.");
            this._oApplied = { name: sName, columns: sColumns };
            this._applyCurrentLayout();
            this._loadLayouts();
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not save layout. Please try again.");
          },
          complete: function () {
            this.getView().setBusy(false);
          }.bind(this),
        });
      },

      /** PUTs the layout back with isDefault "X" (set) or "" (clear). */
      _setLayoutDefault: function (oLayout, bDefault) {
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"];
        this.getView().setBusy(true);
        jQuery.ajax({
          url:
            Base_url +
            "/api/layout/" +
            [APP_ID, sEmpId, oLayout.name].map(encodeURIComponent).join("/"),
          method: "PUT",
          contentType: "application/json",
          headers: this._layoutHeaders(),
          data: JSON.stringify({
            applicationId: APP_ID,
            employeeId: sEmpId,
            layoutName: oLayout.name,
            isDefault: bDefault ? "X" : "",
            columns: oLayout.columns,
            sessionId: oCookies["sessionId"],
          }),
          success: function () {
            MessageToast.show(
              "'" +
                oLayout.name +
                (bDefault
                  ? "' is now the default layout."
                  : "' is no longer the default layout."),
            );
            this._loadLayouts();
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not update default layout. Please try again.");
          },
          complete: function () {
            this.getView().setBusy(false);
          }.bind(this),
        });
      },

      /**
       * Applies what the user last chose, or else the default layout. Runs after
       * every search, because the columns are rebuilt each time.
       */
      _applyCurrentLayout: function () {
        var oLayout =
          this._oApplied ||
          (this._aLayouts || []).find(function (o) {
            return o.isDefault;
          });
        if (oLayout && this._applyLayoutColumns(oLayout.columns)) {
          this.getView()
            .getModel("report")
            .setProperty("/appliedLayout", oLayout.name);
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
        var aCols = this.byId("reportTable").getColumns();
        function isWanted(oCol) {
          return aKeys.indexOf(oCol.data("key").toLowerCase()) !== -1;
        }
        // never hide every column for a layout that matches nothing
        if (!aCols.some(isWanted)) {
          return false;
        }
        var oTable = this.byId("reportTable");
        aCols.forEach(function (oCol) {
          if (!isWanted(oCol) && oCol.getFiltered()) {
            oTable.filter(oCol, "");
          }
          oCol.setVisible(isWanted(oCol));
        });
        return true;
      },

      /** Exports the visible columns, with the table's current sort and filter. */
      onExportExcel: function () {
        var oTable = this.byId("reportTable");
        var oBinding = oTable.getBinding("rows");
        var aRows = oBinding
          ? oBinding.getAllCurrentContexts().map(function (oContext) {
              return oContext.getObject();
            })
          : [];
        if (!aRows.length) {
          MessageToast.show("No data to export.");
          return;
        }
        var aColumns = oTable
          .getColumns()
          .filter(function (oCol) {
            return oCol.getVisible();
          })
          .map(function (oCol) {
            var oColumn = {
              label: oCol.getLabel().getText(),
              property: oCol.data("key"),
              type: oCol.data("type"),
            };
            if (oColumn.type === "date") {
              oColumn.format = "dd-mm-yyyy";
              oColumn.utc = true;
            }
            return oColumn;
          });

        var oSheet = new Spreadsheet({
          workbook: { columns: aColumns },
          dataSource: aRows,
          fileName: "MIC_Rejection_Report.xlsx",
        });
        oSheet.build().finally(function () {
          oSheet.destroy();
        });
      },

      /** Popup to pick a saved layout and apply it to the table columns. */
      onLayouts: function () {
        var that = this;
        var aLayouts = this._aLayouts || [];
        if (!this.byId("reportTable").getColumns().length) {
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
            !!oSel && aLayouts[oList.indexOfItem(oSel)].isDefault,
          );
        });

        var oDialog = new Dialog({
          title: "Layouts",
          contentWidth: "22rem",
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
              that._oApplied = {
                name: oLayout.name,
                columns: oLayout.columns,
              };
              that._applyCurrentLayout();
              if (oMakeDefault.getSelected() !== oLayout.isDefault) {
                that._setLayoutDefault(oLayout, oMakeDefault.getSelected());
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

      /** Lists all table columns; visible ones are ticked. */
      onColumnSettings: function () {
        var that = this;
        var aCols = this.byId("reportTable").getColumns();
        if (!aCols.length) {
          MessageToast.show("Load the report first.");
          return;
        }
        var oList = new List({ mode: "MultiSelect", includeItemInSelection: true });
        aCols.forEach(function (oCol) {
          oList.addItem(
            new StandardListItem({
              title: oCol.getLabel().getText(),
              selected: oCol.getVisible(),
            }).data("key", oCol.data("key")),
          );
        });

        var oSelectAll = new CheckBox({
          text: "Select All",
          select: function (oEvt) {
            var bSel = oEvt.getParameter("selected");
            oList.getItems().forEach(function (oItem) {
              oItem.setSelected(bSel);
            });
          },
        }).addStyleClass("sapUiSmallMarginBegin");
        function syncSelectAll() {
          oSelectAll.setSelected(
            oList.getItems().every(function (oItem) {
              return oItem.getSelected();
            }),
          );
        }
        oList.attachSelectionChange(syncSelectAll);
        syncSelectAll();

        var oDialog = new Dialog({
          title: "Column Settings",
          contentWidth: "22rem",
          contentHeight: "24rem",
          content: [oSelectAll, oList],
          beginButton: new Button({
            text: "Apply",
            type: "Emphasized",
            press: function () {
              var sColumns = oList
                .getSelectedItems()
                .map(function (oItem) {
                  return oItem.data("key");
                })
                .join(",");
              if (!sColumns) {
                MessageToast.show("Select at least one column.");
                return;
              }
              that._oApplied = { name: "", columns: sColumns };
              that._applyCurrentLayout();
              oDialog.close();
              that._askLayoutName(sColumns);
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

      /** Asks for a layout name; Cancel keeps the change without saving it. */
      _askLayoutName: function (sColumns) {
        var that = this;
        var oInput = new Input({
          width: "100%",
          placeholder: "Layout name",
          liveChange: function (oEvt) {
            oSave.setEnabled(!!oEvt.getParameter("value").trim());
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
              sColumns,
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
        var oInitial = this._parseCookies();

        this._oSessionCheckTimer = setInterval(
          function () {
            var oCookies = this._parseCookies();
            var sEmployeeId = oCookies["employeeId"];
            var sSessionId = oCookies["sessionId"];

            var bExpired = !sEmployeeId || !sSessionId;
            var bUserChanged =
              !bExpired && sEmployeeId !== oInitial["employeeId"];
            var bSessionChanged =
              !bExpired && !bUserChanged && sSessionId !== oInitial["sessionId"];

            if (!bExpired && !bUserChanged && !bSessionChanged) {
              return;
            }
            clearInterval(this._oSessionCheckTimer);

            if (bSessionChanged) {
              MessageBox.warning("New session detected. Refresh to continue.", {
                title: "Session Updated",
                actions: ["Refresh"],
                onClose: function () {
                  window.location.reload();
                },
              });
              return;
            }

            MessageBox.warning(
              bUserChanged
                ? "Another user has logged in. Please log in again."
                : "Your session has expired. Please log in again.",
              {
                title: "Session Expired",
                actions: [MessageBox.Action.OK],
                onClose: function () {
                  window.location.href = Login_Url;
                },
              },
            );
          }.bind(this),
          SESSION_CHECK_MS,
        );
      },

      /**
       * Runs once on init. Returns true if all required session cookies are
       * present and the user is authorized for this app. Otherwise hides the
       * view and shows a blocking dialog.
       */
      _enforceSession: function () {
        var oCookies = this._parseCookies();
        var bLoggedIn = ["employeeId", "sessionId", "plant"].every(function (k) {
          return !!oCookies[k];
        });
        var bAuthorized = (oCookies["appIds"] || "")
          .split(",")
          .map(function (s) {
            return s.trim();
          })
          .includes(APP_ID);

        if (bLoggedIn && bAuthorized) {
          return true;
        }

        this.getView().setVisible(false);

        var oHTML = new HTML({
          content:
            "<div class='unauth-body'>" +
            "<div class='unauth-icon-wrap'><div class='unauth-icon'>&#128274;</div></div>" +
            "<div class='unauth-title'>" +
            (bLoggedIn ? "Access Denied" : "Unauthorized") +
            "</div>" +
            "<div class='unauth-subtitle'>" +
            (bLoggedIn
              ? "You're not authorized to use this app"
              : "Invalid Login Session") +
            "</div>" +
            "<div class='unauth-hint'>" +
            (bLoggedIn
              ? "Contact your administrator to get access"
              : "Re-login to continue using the app") +
            "</div>" +
            "<div class='unauth-divider'></div>" +
            (bLoggedIn
              ? ""
              : "<a class='unauth-login' href='" + Login_Url + "'>Go to Login</a>") +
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
        }).addStyleClass("unauthDialog");

        oDialog.open();
        return false;
      },

      // ─────────────────────────────────────────────────────────────
      // ACTION HANDLERS
      // ─────────────────────────────────────────────────────────────

      /** Employee info popup (same card as the LoginApp launchpad). */
      onEmpIdPress: function (oEvent) {
        var oBtn = oEvent.getSource();
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"] || "";
        var sSesId = oCookies["sessionId"] || "";

        if (!sEmpId) {
          MessageBox.error("Employee ID not found in session.");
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
        var row = function (sLabel, vValue) {
          return (
            "<div class='empInfo-row'><span class='empInfo-label'>" +
            sLabel +
            "</span><span class='empInfo-value'>" +
            esc(vValue) +
            "</span></div>"
          );
        };

        this.getView().setBusy(true);

        jQuery.ajax({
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
            var d = oData || {};
            var oHTML = new HTML({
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
                row("Email", d.email) +
                row("Employee Type", d.employeeType) +
                row("Production Role", d.productionRole) +
                row("Designation", d.officialDesignation) +
                "</div>" +
                "</div>",
            });

            var oPopover = new Popover({
              contentWidth: "320px",
              showHeader: false,
              showArrow: true,
              placement: "Bottom",
              content: [oHTML],
              afterClose: function () {
                oPopover.destroy();
                if (this._oEmpPopover === oPopover) {
                  this._oEmpPopover = null;
                }
              }.bind(this),
            }).addStyleClass("empInfoDialog");

            this._oEmpPopover = oPopover;
            this.getView().addDependent(oPopover);
            oPopover.openBy(oBtn);
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Failed to fetch employee info");
          },
          complete: function () {
            this.getView().setBusy(false);
          }.bind(this),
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
              clearInterval(this._oSessionCheckTimer);
              SESSION_COOKIES.forEach(function (sName) {
                document.cookie = sName + "=; path=/; max-age=0";
              });
              window.location.href = Login_Url;
            }.bind(this),
          }),
          endButton: new Button({
            text: "No",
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
