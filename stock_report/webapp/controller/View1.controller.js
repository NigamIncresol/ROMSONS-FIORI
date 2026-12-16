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
    "sap/m/Label",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/SearchField",
    "sap/m/VBox",
    "sap/ui/table/Column",
    "sap/ui/export/Spreadsheet",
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
    Label,
    List,
    StandardListItem,
    SearchField,
    VBox,
    Column,
    Spreadsheet,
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
      {
        key: "mrpController",
        label: "MRP Controller",
        path: "mrp_controllers",
        required: true,
      },
      {
        key: "material",
        label: "Material Code",
        path: "materials",
        paged: true,
      },
      { key: "materialType", label: "Material Type", path: "material_types" },
      { key: "house", label: "House ID", path: "houses" },
      { key: "department", label: "Department", path: "departments" },
      { key: "family", label: "Family", path: "families" },
    ];

    const STOCK_PAGE_SIZE = 50;

    // Friendly headings for known SAP field names (key lower-cased, symbols stripped)
    const COLUMN_LABELS = {
      werks: "Plant",
      plant: "Plant",
      dispo: "MRP Controller",
      mrpcontroller: "MRP Controller",
      matnr: "Material Code",
      material: "Material Code",
      maktx: "Material Description",
      mtart: "Material Type",
      matkl: "Material Group",
      meins: "UoM",
      lgort: "Storage Location",
      labst: "Unrestricted Stock",
    };

    /** "stockQty" / "STOCK_QTY" -> "Stock Qty" unless a known label exists. */
    function toHeading(sKey) {
      var sNorm = sKey.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (COLUMN_LABELS[sNorm]) {
        return COLUMN_LABELS[sNorm];
      }
      return sKey
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .trim()
        .toLowerCase()
        .replace(/\b\w/g, function (c) {
          return c.toUpperCase();
        });
    }

    // Columns not shown in the results table (matched on lower-cased key, symbols stripped)
    const HIDDEN_COLUMNS =
      /^(family|employeeid|houseid|sessionid|department|housedesc\w*)$/;

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "stock_report",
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

    return Controller.extend("stockreport.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "stockreport/images/logoNew.svg",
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
            hasActiveFilters: false,
            activeFiltersText: "",
          }),
          "stockModel",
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
              this._oCriteria = {};
            }
          }.bind(this),
          300,
        );
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      /** Loads the first page for the criteria chosen in the popup. */
      _loadStock: function () {
        var oC = this._oCriteria || {};
        var aApplied = F4_FIELDS.filter(function (o) {
          return (oC[o.key] || "").trim();
        }).map(function (o) {
          return o.label + ": " + oC[o.key].trim();
        });
        this.getView()
          .getModel("stockModel")
          .setProperty(
            "/appliedCriteria",
            "Applied Filters: " + aApplied.join("  |  "),
          );
        this._aAllItems = [];
        this._iSkip = 0;
        this._fetchStockPage();
      },

      /** Exports the rows currently loaded in the table to an .xlsx file. */
      onExportExcel: function () {
        var aRows = this.getView().getModel("stockModel").getProperty("/items");
        if (!aRows || !aRows.length || !this._aExportColumns) {
          MessageToast.show("No data to export.");
          return;
        }
        new Spreadsheet({
          workbook: { columns: this._aExportColumns },
          dataSource: aRows,
          fileName: "Stock_Report.xlsx",
        })
          .build()
          .finally(function () {
            /* spreadsheet instance is single-use */
          });
      },

      onLoadMore: function () {
        this._fetchStockPage();
      },

      _fetchStockPage: function () {
        var oC = this._oCriteria || {};
        var oCookies = this._parseCookies();
        var oParams = {
          plant: oC.plant,
          mrpController: oC.mrpController,
          material: oC.material,
          materialType: oC.materialType,
          houseId: oC.house,
          department: oC.department,
          family: oC.family,
          employeeId: oCookies["employeeId"],
          sessionId: oCookies["sessionId"],
          top: STOCK_PAGE_SIZE,
          skip: this._iSkip,
        };
        Object.keys(oParams).forEach(function (k) {
          if (oParams[k] === undefined || oParams[k] === "") {
            delete oParams[k];
          }
        });

        this.byId("dynamicPage").setBusy(true);

        $.ajax({
          url: Base_url + "/api/report/stockreport?" + $.param(oParams),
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
            this._aAllItems = this._aAllItems.concat(aRows);
            this._iSkip += aRows.length;
            var bMore =
              oResponse.has_more !== undefined
                ? !!oResponse.has_more
                : aRows.length === STOCK_PAGE_SIZE;
            this.getView()
              .getModel("stockModel")
              .setProperty("/hasMore", bMore);
            this.getView()
              .getModel("stockModel")
              .setProperty("/hasResults", true);
            this._buildStockTable();
            this._applyAllFilters();
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Could not load stock report. Please try again.");
          },
          complete: function () {
            this.byId("dynamicPage").setBusy(false);
          }.bind(this),
        });
      },

      /** Builds table columns from the keys of the first returned row. */
      _buildStockTable: function () {
        var oTable = this.byId("stockTable");
        var oFirst = this._aAllItems[0];
        if (!oTable || !oFirst || oTable.getColumns().length) {
          return;
        }
        var aKeys = Object.keys(oFirst).filter(function (k) {
          var sNorm = k.toLowerCase().replace(/[^a-z0-9]/g, "");
          return (
            k !== "__metadata" &&
            typeof oFirst[k] !== "object" &&
            !HIDDEN_COLUMNS.test(sNorm)
          );
        });
        this._aExportColumns = aKeys.map(function (sKey) {
          return { label: toHeading(sKey), property: sKey, type: "string" };
        });
        aKeys.forEach(function (sKey) {
          oTable.addColumn(
            new Column({
              width: "6rem",
              label: new Text({ text: toHeading(sKey), wrapping: true }),
              template: new Text({
                text: "{stockModel>" + sKey + "}",
                wrapping: false,
              }),
              sortProperty: sKey,
              filterProperty: sKey,
            }),
          );
        });
        oTable.bindRows("stockModel>/items");
      },

      // ─────────────────────────────────────────────────────────────
      // START-UP CRITERIA POPUP (with F4 value helps)
      // ─────────────────────────────────────────────────────────────

      _f4Url: function (sPath, oExtra) {
        var oCookies = this._parseCookies();
        return (
          Base_url +
          "/api/f4/stock_report/" +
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

      _getField: function (oControl) {
        var sKey = oControl.data("field");
        return F4_FIELDS.filter(function (o) {
          return o.key === sKey;
        })[0];
      },

      onCriteriaChange: function (oEvt) {
        var oField = this._getField(oEvt.getSource());
        this._oCriteria[oField.key] = oEvt.getParameter("value");
      },

      onValueHelp: function (oEvt) {
        var oInput = oEvt.getSource();
        this._openValueHelp(this._getField(oInput), oInput);
      },

      onFind: function () {
        var that = this;
        var aMissing = F4_FIELDS.filter(function (o) {
          return o.required && !(that._oCriteria[o.key] || "").trim();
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
        this._loadStock();
      },

      _openValueHelp: function (oField, oInput) {
        var that = this;
        var iSkip = 0;
        var oList = new List({ mode: "SingleSelectMaster" });
        var oSearch = new SearchField({
          liveChange: function (oEvt) {
            var sQ = (oEvt.getParameter("newValue") || "").toUpperCase();
            oList.getItems().forEach(function (oItem) {
              oItem.setVisible(
                (oItem.getTitle() + " " + oItem.getDescription())
                  .toUpperCase()
                  .indexOf(sQ) !== -1,
              );
            });
          },
        });
        var oMore = new Button({
          text: "Load More",
          visible: !!oField.paged,
          press: function () {
            load();
          },
        });
        var oDlg = new Dialog({
          title: oField.label,
          contentWidth: "28rem",
          contentHeight: "24rem",
          content: [oSearch, oList, oMore],
          endButton: new Button({
            text: "Cancel",
            press: function () {
              oDlg.close();
            },
          }),
          afterClose: function () {
            oDlg.destroy();
          },
        });
        oList.attachSelectionChange(function (oEvt) {
          var sKey = oEvt.getParameter("listItem").getTitle();
          oInput.setValue(sKey);
          that._oCriteria[oField.key] = sKey;
          oDlg.close();
        });

        function load() {
          oDlg.setBusy(true);
          $.ajax({
            url: that._f4Url(
              oField.path,
              oField.paged ? { top: 20, skip: iSkip } : null,
            ),
            method: "GET",
            headers: ngrokHeaders,
            success: function (oResp) {
              var aRows = oResp.values || [];
              aRows.forEach(function (oRow) {
                oList.addItem(
                  new StandardListItem({
                    title: oRow.key,
                    description: oRow.text,
                  }),
                );
              });
              iSkip += aRows.length;
              oMore.setVisible(!!oResp.has_more);
            },
            error: function (oXHR) {
              sapShowError(oXHR, "Could not load " + oField.label + " list.");
            },
            complete: function () {
              oDlg.setBusy(false);
            },
          });
        }

        oDlg.open();
        load();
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

        var oModel = this.getView().getModel("stockModel");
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
        var bAuthorized = aAppIds.indexOf("stock_report") !== -1;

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
