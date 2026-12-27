sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageBox",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/export/Spreadsheet",
  ],
  (Controller, MessageBox, JSONModel, Filter, FilterOperator, Spreadsheet) => {
    "use strict";

    // TODO: keep in sync with View1.controller.js
    const Login_Url = "http://localhost:9000/index.html";
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp";
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";

    const Base_url = "http://localhost:3000";
    // const Base_url = "http://192.168.1.61:3000";
    // const Base_url = "http://192.168.0.136:3000";
    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "order_conf_list",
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

    return Controller.extend("prodorderconfirmlistall.controller.Rework", {
      // "/Date(<ms>)/" -> "dd MMM yyyy"
      formatODataDate: function (sDate) {
        var o = sDate && sDate.toString().match(/\/Date\((\d+)\)\//);
        if (!o) {
          return "";
        }
        var d = new Date(parseInt(o[1], 10));
        var aM = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        return (
          String(d.getUTCDate()).padStart(2, "0") + " " +
          aM[d.getUTCMonth()] + " " + d.getUTCFullYear()
        );
      },

      // "PT04H40M21S" -> "04:40:21"
      formatDuration: function (sDur) {
        var o = sDur && sDur.toString().match(/PT(\d+)H(\d+)M(\d+)S/);
        return o ? o[1].padStart(2, "0") + ":" + o[2] + ":" + o[3] : "";
      },

      formatDateTime: function (sDate, sTime) {
        return (this.formatODataDate(sDate) + " " + this.formatDuration(sTime)).trim();
      },

      onInit: function () {
        this.getView().setModel(
          new JSONModel({ items: [], busy: false }),
          "reworkModel",
        );
        var oLogo = this.byId("reworkLogo");
        if (oLogo) {
          oLogo.setSrc(
            sap.ui.require.toUrl("prodorderconfirmlistall/images/logoNew.svg"),
          );
        }
        this.getOwnerComponent()
          .getRouter()
          .getRoute("RouteRework")
          .attachPatternMatched(this._onRouteMatched, this);
      },

      _parseCookies: function () {
        return document.cookie.split(";").reduce(function (acc, s) {
          var a = s.trim().split("=");
          if (a.length >= 2) {
            acc[decodeURIComponent(a[0])] = decodeURIComponent(a.slice(1).join("="));
          }
          return acc;
        }, {});
      },

      _onRouteMatched: function (oEvent) {
        var oQuery = (oEvent.getParameter("arguments") || {})["?query"] || {};
        this._oPreset = oQuery.order
          ? {
              order: oQuery.order,
              shift: oQuery.shift || "",
              date: oQuery.date || "",
              jobCard: oQuery.jobCard || "",
            }
          : null;
        this.byId("rwOrderInput").setValue(this._oPreset ? this._oPreset.order : "");
        this.byId("rwOperatorInput").setValue("");
        this._updatePresetStrip();

        var o = this._parseCookies();
        if (!o.employeeId || !o.sessionId || !o.plant) {
          window.location.href = Login_Url;
          return;
        }
        this.getView().setModel(
          new JSONModel({ employeeId: o.employeeId, plant: o.plant }),
          "appModel",
        );
        this._fetchRework(o);
      },

      // GET /api/productionconfirmation/allsavedrework/:employeeId/:plant/:sessionId
      _fetchRework: function (o) {
        var oModel = this.getView().getModel("reworkModel");
        var sUrl =
          Base_url +
          "/api/productionconfirmation/allsavedrework/" +
          encodeURIComponent(o.employeeId) + "/" +
          encodeURIComponent(o.plant) + "/" +
          encodeURIComponent(o.sessionId);

        oModel.setProperty("/busy", true);
        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            var aItems = Array.isArray(oResponse)
              ? oResponse
              : (oResponse && (oResponse.results || oResponse.data)) || [];
            console.log("Saved rework:", aItems);
            oModel.setProperty("/items", aItems);
            oModel.setProperty("/busy", false);
            this.onApplyFilter();
          }.bind(this),
          error: function (oErr) {
            oModel.setProperty("/busy", false);
            sapShowError(oErr, (oErr.responseJSON &&
                (oErr.responseJSON.message || oErr.responseJSON.error)) ||
                "Failed to load rework details.");
          },
        });
      },

      // ── Filters (client side) ───────────────────────────────────────
      onApplyFilter: function () {
        var sOrder = (this.byId("rwOrderInput").getValue() || "").trim();
        var sOper = (this.byId("rwOperatorInput").getValue() || "").trim();
        var aFilters = [];
        var oP = this._oPreset;
        if (oP && oP.shift) {
          aFilters.push(new Filter("Shfid", FilterOperator.EQ, oP.shift.toUpperCase()));
        }
        if (oP && oP.date) {
          aFilters.push(
            new Filter({
              path: "Shtdt",
              // UI5 upper-cases strings before test(), so match case-insensitively
              test: function (sValue) {
                var o = sValue && sValue.toString().match(/\/Date\((\d+)\)\//i);
                return (
                  !!o &&
                  new Date(parseInt(o[1], 10)).toISOString().split("T")[0] === oP.date
                );
              },
            }),
          );
        }
        if (sOrder) {
          aFilters.push(new Filter("Aufnr", FilterOperator.Contains, sOrder));
        }
        if (sOper) {
          aFilters.push(
            new Filter({
              and: false,
              filters: [
                new Filter("OperEmpid", FilterOperator.Contains, sOper),
                new Filter("OperName", FilterOperator.Contains, sOper),
              ],
            }),
          );
        }
        this.byId("reworkTable").getBinding("rows").filter(aFilters);
      },

      onClearFilter: function () {
        this.byId("rwOrderInput").setValue("");
        this.byId("rwOperatorInput").setValue("");
        this._oPreset = null;
        this._updatePresetStrip();
        this.onApplyFilter();
      },

      _updatePresetStrip: function () {
        var oStrip = this.byId("presetStrip");
        var oP = this._oPreset;
        oStrip.setVisible(!!oP);
        if (oP) {
          oStrip.setText(
            "Filter pre-applied for job card " +
              (oP.jobCard || oP.order) +
              " (Order " + oP.order +
              (oP.shift ? ", Shift " + oP.shift : "") +
              (oP.date ? ", " + oP.date : "") +
              "). Use Clear Filter to see all rework.",
          );
        }
      },

      // ── F4 value helps (GET /api/f4/rework_entry/:helpId) ───────────
      onOrderValueHelp: function () {
        this._openF4("orders_with_rework", "Select Order", "rwOrderInput");
      },

      onOperatorValueHelp: function () {
        this._openF4("rework_operators", "Select Operator", "rwOperatorInput");
      },

      _openF4: function (sHelpId, sTitle, sInputId) {
        var o = this._parseCookies();
        var sUrl =
          Base_url +
          "/api/f4/rework_entry/" +
          sHelpId +
          "?empid=" + encodeURIComponent(o.employeeId) +
          "&sesid=" + encodeURIComponent(o.sessionId) +
          "&plant=" + encodeURIComponent(o.plant);

        this.getView().setBusy(true);
        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            // { values: [{ key, key2, text, info }] }
            var aRows = ((oResponse && oResponse.values) || []).map(function (r) {
              return {
                key: String(r.key),
                title: String(r.key),
                description: [r.text, r.info].filter(Boolean).join(" · "),
              };
            });
            this._showF4Dialog(sTitle, aRows, sInputId);
          }.bind(this),
          error: function (oXHR) {
            sapShowError(oXHR, "Failed to fetch " + sTitle.toLowerCase() + " list.");
          },
          complete: function () {
            this.getView().setBusy(false);
          }.bind(this),
        });
      },

      _showF4Dialog: function (sTitle, aRows, sInputId) {
        var that = this;
        var oDialog = new sap.m.SelectDialog({
          title: sTitle,
          noDataText: "No data found",
          items: {
            path: "/items",
            template: new sap.m.StandardListItem({
              title: "{title}",
              description: "{description}",
              customData: [
                new sap.ui.core.CustomData({ key: "f4key", value: "{key}" }),
              ],
            }),
          },
          search: function (oEvent) {
            var sValue = oEvent.getParameter("value");
            oEvent.getSource().getBinding("items").filter(
              sValue
                ? [
                    new Filter({
                      and: false,
                      filters: ["title", "description"].map(function (sPath) {
                        return new Filter(sPath, FilterOperator.Contains, sValue);
                      }),
                    }),
                  ]
                : [],
            );
          },
          confirm: function (oEvent) {
            var oItem = oEvent.getParameter("selectedItem");
            if (oItem) {
              that.byId(sInputId).setValue(oItem.data("f4key"));
              that.onApplyFilter();
            }
          },
          afterClose: function () {
            oDialog.destroy();
          },
        });
        oDialog.setModel(new JSONModel({ items: aRows }));
        this.getView().addDependent(oDialog);
        oDialog.open();
      },

      // ── Export (currently filtered rows) to Excel ───────────────────
      onExportExcel: function () {
        var oBinding = this.byId("reworkTable").getBinding("rows");
        var aRows = oBinding
          .getContexts(0, oBinding.getLength())
          .map(function (oCtx) {
            var o = oCtx.getObject();
            return {
              order: o.Aufnr,
              operation: o.Vornr,
              opDesc: o.Ltxa1,
              lot: o.Prueflos,
              shiftDate: this.formatODataDate(o.Shtdt),
              shift: o.Shfid,
              operatorId: o.OperEmpid,
              operatorName: o.OperName,
              qty: Number(o.RwkQty),
              unit: o.Meins,
              start: this.formatDateTime(o.StartDate, o.StartTime),
              end: this.formatDateTime(o.EndDate, o.EndTime),
              duration: o.DurationMin,
              supvId: o.SupvEmpid,
              supvName: o.SupvName,
              created: this.formatDateTime(o.CreatedDate, o.CreatedTime),
            };
          }, this);
        if (!aRows.length) {
          MessageBox.information("No data to export.");
          return;
        }
        var oSheet = new Spreadsheet({
          workbook: {
            columns: [
              { label: "Order", property: "order" },
              { label: "Operation", property: "operation" },
              { label: "Op. Description", property: "opDesc" },
              { label: "Inspection Lot", property: "lot" },
              { label: "Shift Date", property: "shiftDate" },
              { label: "Shift", property: "shift" },
              { label: "Operator ID", property: "operatorId" },
              { label: "Operator Name", property: "operatorName" },
              { label: "Rework Qty", property: "qty", type: "Number" },
              { label: "Unit", property: "unit" },
              { label: "Start", property: "start" },
              { label: "End", property: "end" },
              { label: "Duration (min)", property: "duration", type: "Number" },
              { label: "Supervisor ID", property: "supvId" },
              { label: "Supervisor Name", property: "supvName" },
              { label: "Created On", property: "created" },
            ],
          },
          dataSource: aRows,
          fileName: "Rework_Details.xlsx",
        });
        oSheet.build().finally(function () {
          oSheet.destroy();
        });
      },

      onNavBack: function () {
        this.getOwnerComponent().getRouter().navTo("RouteView1");
      },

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
              ["employeeId", "sessionId", "plant", "appIds"].forEach(function (sKey) {
                document.cookie =
                  sKey + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
              });
              window.location.href = Login_Url;
            }
          },
        });
      },
    });
  },
);
