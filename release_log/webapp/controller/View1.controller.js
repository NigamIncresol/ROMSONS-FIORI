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
    "sap/ui/table/Column",
    "sap/m/Input",
    "sap/m/Label",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/ObjectListItem",
    "sap/m/ObjectStatus",
    "sap/m/CheckBox",
    "sap/m/VBox",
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
    UiColumn,
    Input,
    Label,
    List,
    StandardListItem,
    ObjectListItem,
    ObjectStatus,
    CheckBox,
    VBox,
  ) {
    "use strict";

    const LAYOUT_APP_ID = "order_release_report";

    const PAGE_SIZE = 13;

    // Release log table columns
    const COLUMNS = [
      { key: "Werks", label: "Plant", width: "5rem" },
      { key: "Aufnr", label: "Order", width: "8rem" },
      { key: "Auart", label: "Order Type", width: "6rem" },
      { key: "Ordst", label: "Status", width: "5rem" },
      { key: "Matnr", label: "Material", width: "11rem" },
      { key: "Maktx", label: "Material Description", width: "15rem" },
      { key: "Charg", label: "Batch", width: "8rem" },
      { key: "Psmng", label: "Order Qty", width: "6rem", number: true },
      { key: "Meins", label: "UoM", width: "4rem" },
      { key: "HouseId", label: "House ID", width: "5rem" },
      { key: "HouseDesc", label: "House", width: "11rem" },
      { key: "Department", label: "Department", width: "6rem" },
      { key: "RelEmpid", label: "Released By (ID)", width: "8rem" },
      { key: "RelEname", label: "Released By", width: "10rem" },
      { key: "RelDate", label: "Release Date", width: "7rem" },
      { key: "RelTime", label: "Release Time", width: "6rem" },
      { key: "RelUser", label: "SAP User", width: "7rem" },
      { key: "Source", label: "Source", width: "5rem" },
    ];

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "order_release_report",
    };

    //Localhost Urls
    const Login_Url = "http://localhost:9000/index.html";

    //Internal Urls
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";

    // Production URLs
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";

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

    return Controller.extend("releaselog.controller.View1", {
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            this.byId("logoImage").setSrc(
              sap.ui.require.toUrl("releaselog/images/logoNew.svg"),
            );
          }.bind(this),
        );

        this.getView().setModel(
          new JSONModel({ employeeId: "", plant: "" }),
          "appModel",
        );

        this.getView().setModel(new JSONModel({ items: [], summaryText: "" }),
          "logModel",
        );
        this.getView().getModel("logModel").setSizeLimit(100000);

        setTimeout(
          function () {
            var oCookies = this._parseCookies();
            var oModel = this.getView().getModel("appModel");
            oModel.setProperty("/employeeId", oCookies["employeeId"] || "");
            oModel.setProperty("/plant", oCookies["plant"] || "");

            if (this._enforceSession()) {
              this._startSessionCheck();
              this._loadLayouts();
              this._loadReleaseLog();
            }
          }.bind(this),
          300,
        );
      },

      onExit: function () {
        clearInterval(this._oSessionCheckTimer);
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      /** GET /api/productionOrder/getOrderReleaseLog/:employeeId/:sessionId */
      _loadReleaseLog: function () {
        var oCookies = this._parseCookies();
        var oPage = this.byId("dynamicPage");
        oPage.setBusy(true);

        $.ajax({
          url:
            Base_url +
            "/api/productionOrder/getOrderReleaseLog/" +
            encodeURIComponent(oCookies["employeeId"]) +
            "/" +
            encodeURIComponent(oCookies["sessionId"]),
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
            this._aAllItems = aRows.map(this._formatRow);
            this._buildTable();
            this._applyFilter();
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load order release log. Please try again.");
          },
          complete: function () {
            oPage.setBusy(false);
          },
        });
      },

      onRefresh: function () {
        this._loadReleaseLog();
      },

      /** Builds the table columns from the fixed COLUMNS definition. */
      _buildTable: function () {
        var oTable = this.byId("logTable");
        if (!oTable || oTable.getColumns().length) {
          return;
        }
        COLUMNS.forEach(function (oCol) {
          oTable.addColumn(
            new UiColumn({
              width: oCol.width || "7rem",
              hAlign: oCol.number ? "End" : "Begin",
              label: new Text({ text: oCol.label, wrapping: true }),
              template: new Text({
                text: "{logModel>" + oCol.key + "}",
                wrapping: false,
              }),
              sortProperty: oCol.key,
              filterProperty: oCol.key,
              autoResizable: true,
            }).data("key", oCol.key),
          );
        });
        this._applyDefaultLayout();
      },

      // ─────────────────────────────────────────────────────────────
      // LAYOUTS (GET / POST / PUT /api/layout)
      // ─────────────────────────────────────────────────────────────

      _setAppliedLayout: function (sName) {
        this.getView().getModel("logModel").setProperty("/appliedLayout", sName || "");
      },

      _layoutHeaders: function () {
        var oCookies = this._parseCookies();
        return Object.assign({}, ngrokHeaders, {
          "x-rk-empid": oCookies["employeeId"],
          "x-rk-sesid": oCookies["sessionId"],
          "x-rk-appid": LAYOUT_APP_ID,
        });
      },

      /** GET /api/layout - fetches the user's saved layouts for this app. */
      _loadLayouts: function () {
        var sEmpId = this._parseCookies()["employeeId"];
        var that = this;
        this._aLayouts = [];

        $.ajax({
          url:
            Base_url +
            "/api/layout?" +
            $.param({ applicationId: LAYOUT_APP_ID, employeeId: sEmpId }),
          method: "GET",
          headers: this._layoutHeaders(),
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

      /** Applies the default layout once both the layouts and the table exist. */
      _applyDefaultLayout: function () {
        var oTable = this.byId("logTable");
        if (this._bDefaultApplied || !oTable || !oTable.getColumns().length) {
          return;
        }
        var oDefault = (this._aLayouts || []).filter(function (o) {
          return o.isDefault;
        })[0];
        if (oDefault) {
          this._bDefaultApplied = true;
          this._applyLayoutColumns(oDefault.columns);
          this._setAppliedLayout(oDefault.name);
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
        var aCols = this.byId("logTable").getColumns();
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
        var oTable = this.byId("logTable");
        var aLayouts = this._aLayouts || [];
        if (!oTable || !oTable.getColumns().length) {
          MessageToast.show("Load the report first.");
          return;
        }
        if (!aLayouts.length) {
          MessageToast.show("No saved layouts found.");
          return;
        }
        var oList = new List({ mode: "SingleSelectLeft", includeItemInSelection: true });
        aLayouts.forEach(function (o) {
          var oItem = new ObjectListItem({ title: o.name });
          if (o.isDefault) {
            oItem.setFirstStatus(new ObjectStatus({ text: "Default", state: "Success" }));
          }
          oList.addItem(oItem);
        });
        var oMakeDefault = new CheckBox({
          text: "Make selected layout default",
        }).addStyleClass("sapUiSmallMarginBegin");

        // Pre-select the checkbox when the chosen layout is the current default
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
              that._setAppliedLayout(oLayout.name);
              // PUT only when the default flag actually changed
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

      /** PUT /api/layout/:app/:emp/:name - sets (isDefault "X") or clears (isDefault "") the default flag. */
      _makeLayoutDefault: function (oLayout, bDefault) {
        var oCookies = this._parseCookies();
        var sEmpId = oCookies["employeeId"];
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
          headers: this._layoutHeaders(),
          data: JSON.stringify({
            applicationId: LAYOUT_APP_ID,
            employeeId: sEmpId,
            layoutName: oLayout.name,
            isDefault: bDefault ? "X" : "",
            columns: oLayout.columns,
            sessionId: oCookies["sessionId"],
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
            sapShowError(oXHR, "Could not set default layout. Please try again.");
          },
          complete: function () {
            that.getView().setBusy(false);
          },
        });
      },

      /** Opens a panel listing all table columns; visible ones are ticked. */
      onColumnSettings: function () {
        var that = this;
        var oTable = this.byId("logTable");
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
          select: function (oEvt) {
            oList.getItems().forEach(function (oItem) {
              oItem.setSelected(oEvt.getParameter("selected"));
            });
          },
        }).addStyleClass("sapUiSmallMarginBegin");
        var fnSyncSelectAll = function () {
          oSelectAll.setSelected(
            oList.getItems().every(function (oItem) {
              return oItem.getSelected();
            }),
          );
        };
        oList.attachSelectionChange(fnSyncSelectAll);
        fnSyncSelectAll();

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
              that._setAppliedLayout("");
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

      /** Asks for a layout name; Save stores the visible columns, Cancel keeps the change local. */
      _askLayoutName: function (aVisible) {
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
            that._setAppliedLayout(oInput.getValue().trim());
            that._saveLayout(oInput.getValue().trim(), oDefault.getSelected(), aVisible);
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

      /** POST /api/layout - saves the layout (name, default flag, visible columns). */
      _saveLayout: function (sName, bDefault, aVisible) {
        var oCookies = this._parseCookies();
        var that = this;

        this.getView().setBusy(true);
        $.ajax({
          url: Base_url + "/api/layout",
          method: "POST",
          contentType: "application/json",
          headers: this._layoutHeaders(),
          data: JSON.stringify({
            applicationId: LAYOUT_APP_ID,
            employeeId: oCookies["employeeId"],
            layoutName: sName,
            isDefault: bDefault ? "X" : "",
            columns: aVisible.join(","),
            sessionId: oCookies["sessionId"],
          }),
          success: function () {
            MessageToast.show("Layout '" + sName + "' saved.");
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

      /** Converts /Date(ms)/ to DD.MM.YYYY, PT14H55M46S to HH:MM:SS, Psmng to number. */
      _formatRow: function (oRow) {
        var oRaw = Object.assign({}, oRow);
        delete oRaw.__metadata;
        var p = function (n) {
          return ("0" + n).slice(-2);
        };
        if (oRaw.Department) {
          oRaw.Department =
            oRaw.Department + " - " + ((oRaw.DepartmentDesc || oRaw.departmentDesc || "").trim() || "NA");
        }
        var m = /\/Date\((-?\d+)\)\//.exec(oRaw.RelDate || "");
        if (m) {
          var d = new Date(parseInt(m[1], 10));
          oRaw.RelDate =
            p(d.getUTCDate()) + "." + p(d.getUTCMonth() + 1) + "." + d.getUTCFullYear();
        }
        var t = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(oRaw.RelTime || "");
        if (t) {
          oRaw.RelTime = p(t[1] || 0) + ":" + p(t[2] || 0) + ":" + p(t[3] || 0);
        }
        if (oRaw.Psmng !== undefined && oRaw.Psmng !== "") {
          oRaw.Psmng = Number(oRaw.Psmng);
        }
        return oRaw;
      },

      onQuickSearch: function (oEvt) {
        this._sQuery = (oEvt.getParameter("newValue") || "").trim().toUpperCase();
        this._applyFilter();
      },

      onClearSearch: function () {
        this._sQuery = "";
        this.byId("quickSearch").setValue("");
        this._applyFilter();
      },

      _applyFilter: function (bKeepPage) {
        var sQ = this._sQuery || "";
        var aAll = this._aAllItems || [];
        var aFiltered = !sQ
          ? aAll
          : aAll.filter(function (oItem) {
              return Object.keys(oItem).some(function (k) {
                return String(oItem[k] === null ? "" : oItem[k]).toUpperCase().indexOf(sQ) !== -1;
              });
            });
        this._aFiltered = aFiltered;
        if (!bKeepPage) {
          this._iShown = PAGE_SIZE;
        }
        var aShown = aFiltered.slice(0, this._iShown);
        var oModel = this.getView().getModel("logModel");
        oModel.setProperty("/items", aShown);
        oModel.setProperty("/hasMore", aShown.length < aFiltered.length);
        oModel.setProperty(
          "/summaryText",
          "Showing " + aShown.length + " of " + aFiltered.length + " release log entries" +
            (sQ ? "  |  Search: " + sQ : ""),
        );
      },

      onLoadMore: function () {
        this._iShown += PAGE_SIZE;
        this._applyFilter(true);
      },

      /** Exports the rows currently shown in the table to an Excel file. */
      onExport: function () {
        var aRows = this._aFiltered || [];
        if (!aRows.length) {
          MessageToast.show("No data to export.");
          return;
        }
        var aVisKeys = this.byId("logTable")
          .getColumns()
          .filter(function (c) {
            return c.getVisible();
          })
          .map(function (c) {
            return c.data("key");
          });
        var aCols = COLUMNS.filter(function (o) {
          return aVisKeys.indexOf(o.key) !== -1;
        }).map(function (o) {
          return { label: o.label, property: o.key, type: o.number ? "Number" : "String" };
        });
        sap.ui.require(["sap/ui/export/Spreadsheet"], function (Spreadsheet) {
          new Spreadsheet({
            workbook: { columns: aCols, context: { sheetName: "Release Log" } },
            dataSource: aRows,
            fileName: "Order_Release_Log.xlsx",
          })
            .build()
            .finally(function () {
              MessageToast.show("Excel export complete.");
            });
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
        var bAuthorized = aAppIds.indexOf("order_release_report") !== -1;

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
