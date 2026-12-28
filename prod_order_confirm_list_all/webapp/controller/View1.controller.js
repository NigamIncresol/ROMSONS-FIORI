sap.ui.define(
  [
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageBox",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/HTML",
    "sap/m/Dialog",
    "sap/ui/core/Fragment",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/export/Spreadsheet",
  ],
  (Controller, MessageBox, JSONModel, HTML, Dialog, Fragment, Filter, FilterOperator, Spreadsheet) => {
    "use strict";

    // TODO: point this at the login app for the environment.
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

    return Controller.extend("prodorderconfirmlistall.controller.View1", {
      formatOrNA: function (vValue) {
        return vValue === null || vValue === undefined || vValue === ""
          ? "NA"
          : vValue;
      },

      // "/Date(<ms>)/" -> "dd MMM yyyy"
      formatODataDate: function (sDate) {
        var oMatch = sDate && sDate.toString().match(/\/Date\((\d+)\)\//);
        if (!oMatch) {
          return sDate || "NA";
        }
        var oDate = new Date(parseInt(oMatch[1], 10));
        var aM = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
        return (
          String(oDate.getUTCDate()).padStart(2, "0") + " " +
          aM[oDate.getUTCMonth()] + " " + oDate.getUTCFullYear()
        );
      },

      // "PT12H20M51S" -> "12:20:51"
      formatDuration: function (sDuration) {
        var o = sDuration && sDuration.toString().match(/PT(\d+)H(\d+)M(\d+)S/);
        return o ? o[1].padStart(2, "0") + ":" + o[2] + ":" + o[3] : "";
      },

      // ── Confirmations popup ─────────────────────────────────────────
      onViewConfirmations: function (oEvent) {
        var oCard = oEvent.getSource().getBindingContext("listModel").getObject();
        var aRows = (oCard.npToConfirmation.results || [])
          .slice()
          .sort(function (x, y) {
            return (x.counter || "").localeCompare(y.counter || "");
          });
        var oModel = new JSONModel({ jobCardNo: oCard.jobCardNo, rows: aRows });

        if (!this._pConfDialog) {
          this._pConfDialog = Fragment.load({
            id: this.getView().getId(),
            name: "prodorderconfirmlistall.view.ConfirmationDialog",
            controller: this,
          }).then(
            function (oDialog) {
              this.getView().addDependent(oDialog);
              return oDialog;
            }.bind(this),
          );
        }
        this._pConfDialog.then(function (oDialog) {
          oDialog.setModel(oModel, "confModel");
          oDialog.open();
        });
      },

      onViewOperatorYield: function (oEvent) {
        var oConf = oEvent.getSource().getBindingContext("confModel").getObject();
        var oModel = new JSONModel({
          confirmationNo: oConf.confirmationNo,
          counter: oConf.counter,
          items: (oConf.npToItem && oConf.npToItem.results) || [],
        });

        if (!this._pYieldDialog) {
          this._pYieldDialog = Fragment.load({
            id: this.getView().getId() + "--yield",
            name: "prodorderconfirmlistall.view.OperatorYieldDialog",
            controller: this,
          }).then(
            function (oDialog) {
              this.getView().addDependent(oDialog);
              return oDialog;
            }.bind(this),
          );
        }
        this._pYieldDialog.then(function (oDialog) {
          oDialog.setModel(oModel, "yieldModel");
          oDialog.open();
        });
      },

      onCloseOperatorYield: function () {
        this._pYieldDialog.then(function (oDialog) {
          oDialog.close();
        });
      },

      onCloseConfirmations: function () {
        this._pConfDialog.then(function (oDialog) {
          oDialog.close();
        });
      },

      // ── Order filter + free-text search (client side) ───────────────
      onFilterChange: function () {
        var sOrder = (this.byId("orderFilterInput").getValue() || "").trim();
        var sQuery = (this.byId("searchField").getValue() || "").trim();
        var sShift = (this.byId("shiftFilterInput").getValue() || "").trim();
        var sDate = this._sFilterDate || "";
        var aFilters = [];

        if (sShift) {
          aFilters.push(
            new Filter("shiftId", FilterOperator.EQ, sShift.toUpperCase()),
          );
        }
        if (sDate) {
          aFilters.push(
            new Filter({
              path: "shiftDt",
              test: function (sValue) {
                // UI5 upper-cases string values before calling test(), so match case-insensitively
                var o = sValue && sValue.toString().match(/\/Date\((\d+)\)\//i);
                return (
                  !!o &&
                  new Date(parseInt(o[1], 10)).toISOString().split("T")[0] ===
                    sDate
                );
              },
            }),
          );
        }

        if (sOrder) {
          aFilters.push(
            new Filter("order", FilterOperator.Contains, sOrder),
          );
        }
        if (sQuery) {
          aFilters.push(
            new Filter({
              and: false,
              filters: [
                "jobCardNo", "order", "shiftId", "Charg",
                "houseDesc", "houseId", "assigOper", "plant",
              ].map(function (sField) {
                return new Filter(sField, FilterOperator.Contains, sQuery);
              }),
            }),
          );
        }
        this.byId("orderTable").getBinding("rows").filter(aFilters);
      },

      // ── F4 value helps (GET /api/f4/:appId/:helpId) ─────────────────
      onOrderValueHelp: function () {
        this._openF4("orders_with_confirmations", "Select Order", function (sKey) {
          this.byId("orderFilterInput").setValue(sKey);
          this.onFilterChange();
        });
      },

      onDateValueHelp: function () {
        this._openF4(
          "shift_dates_confirmations",
          "Select Date",
          function (sKey, sTitle) {
            var rIso = /^\d{4}-\d{2}-\d{2}$/;
            var sDate = this._normalizeF4Date(sKey);
            if (!rIso.test(sDate)) {
              sDate = this._normalizeF4Date(sTitle);
            }
            this._sFilterDate = sDate;
            console.log("F4 date:", sKey, sTitle, "->", this._sFilterDate);
            this.byId("dateFilterInput").setValue(this._sFilterDate);
            this.onFilterChange();
          },
          true,
        );
      },

      onShiftValueHelp: function () {
        this._openF4("shifts", "Select Shift", function (sKey) {
          this.byId("shiftFilterInput").setValue(sKey);
          this.onFilterChange();
        });
      },

      _openF4: function (sHelpId, sTitle, fnSelect, bTitleFromText) {
        var that = this;
        var o = this._getSessionParams();
        sapValueHelp({
          view: this.getView(),
          title: sTitle,
          request: sapF4Request(Base_url +
              "/api/f4/order_conf_list/" +
              sHelpId +
              "?" +
              $.param({
                empid: o.employeeId,
                sesid: o.sessionId,
                plant: o.plant,
              })),
          map: function (r) {
            var o = that._mapF4Rows({ values: [r] }, bTitleFromText)[0];
            return { key: o.key, title: o.title, desc: o.description };
          },
          onSelect: function (oItem, oRow) {
            fnSelect.call(that, oItem.key, oItem.title);
          },
        });
      },

      // F4 response: { values: [{ key, key2, text, info }] }
      _mapF4Rows: function (oResponse, bTitleFromText) {
        return ((oResponse && oResponse.values) || []).map(function (oRow) {
          var aDesc = bTitleFromText ? [oRow.info] : [oRow.text, oRow.info];
          return {
            key: String(oRow.key),
            title: bTitleFromText ? oRow.text || oRow.key : String(oRow.key),
            description: aDesc.filter(Boolean).join(" · "),
          };
        });
      },

      _normalizeF4Date: function (sValue) {
        var sVal = String(sValue || "").trim();
        var oOData = sVal.match(/\/Date\((\d+)\)\//);
        if (oOData) {
          return new Date(parseInt(oOData[1], 10)).toISOString().split("T")[0];
        }
        var oIso = sVal.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (oIso) {
          return oIso[1] + "-" + oIso[2] + "-" + oIso[3];
        }
        var oDots = sVal.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
        if (oDots) {
          return (
            oDots[3] + "-" + oDots[2].padStart(2, "0") + "-" + oDots[1].padStart(2, "0")
          );
        }
        var oText = sVal.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ ,-]*(\d{4})$/);
        if (oText) {
          var iMonth = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(oText[2].toLowerCase()) / 3 + 1;
          if (iMonth % 1 === 0) {
            return oText[3] + "-" + String(iMonth).padStart(2, "0") + "-" + oText[1].padStart(2, "0");
          }
        }
        var oCompact = sVal.match(/^(\d{4})(\d{2})(\d{2})$/);
        if (oCompact) {
          return oCompact[1] + "-" + oCompact[2] + "-" + oCompact[3];
        }
        return sVal;
      },


      // ── Export (currently filtered rows) to Excel ───────────────────
      onExportExcel: function () {
        var oBinding = this.byId("orderTable").getBinding("rows");
        var aRows = oBinding
          .getContexts(0, oBinding.getLength())
          .map(function (oCtx) {
            var o = oCtx.getObject();
            return {
              jobCardNo: o.jobCardNo,
              order: o.order,
              date: this.formatODataDate(o.shiftDt),
              shiftId: o.shiftId,
              batch: this.formatOrNA(o.Charg),
              house: o.houseDesc + " (" + o.houseId + ")",
              assigOper: this.formatOrNA(o.assigOper),
              plant: o.plant,
              confirmations: (o.npToConfirmation.results || []).length,
            };
          }, this);
        if (!aRows.length) {
          MessageBox.information("No data to export.");
          return;
        }
        var oSheet = new Spreadsheet({
          workbook: {
            columns: [
              { label: "Job Card", property: "jobCardNo" },
              { label: "Order", property: "order" },
              { label: "Date", property: "date" },
              { label: "Shift", property: "shiftId" },
              { label: "Batch", property: "batch" },
              { label: "House", property: "house" },
              { label: "Assigned Op.", property: "assigOper" },
              { label: "Plant", property: "plant" },
              { label: "Confirmations", property: "confirmations", type: "Number" },
            ],
          },
          dataSource: aRows,
          fileName: "Job_Card_Confirmation_List.xlsx",
        });
        oSheet.build().finally(function () {
          oSheet.destroy();
        });
      },

      // If a job card is selected, rework opens pre-filtered to it.
      onNavToRework: function () {
        var oTable = this.byId("orderTable");
        var iIdx = oTable.getSelectedIndex();
        var oCtx = iIdx >= 0 ? oTable.getContextByIndex(iIdx) : null;
        var oCard = oCtx && oCtx.getObject();
        var oQuery;
        if (oCard) {
          var o = String(oCard.shiftDt).match(/\/Date\((\d+)\)\//i);
          oQuery = {
            order: oCard.order,
            shift: oCard.shiftId,
            date: o ? new Date(parseInt(o[1], 10)).toISOString().split("T")[0] : "",
            jobCard: oCard.jobCardNo,
          };
        }
        this.getOwnerComponent()
          .getRouter()
          .navTo("RouteRework", oQuery ? { query: oQuery } : {});
      },

      onClearFilter: function () {
        this.byId("orderFilterInput").setValue("");
        this.byId("searchField").setValue("");
        this.byId("shiftFilterInput").setValue("");
        this.byId("dateFilterInput").setValue("");
        this._sFilterDate = "";
        this.onFilterChange();
      },

      onInit: function () {
        var oLogo = this.byId("appLogo");
        if (oLogo) {
          oLogo.setSrc(
            sap.ui.require.toUrl("prodorderconfirmlistall/images/logoNew.svg"),
          );
        }

        var bValid = this._enforceSession();
        if (bValid) {
          this._startSessionCheck();
          this.getView().setModel(
            new JSONModel({ items: [], busy: false }),
            "listModel",
          );
          this._fetchOrderList();
          var oCookies = this._parseCookies();
          this.getView().setModel(
            new JSONModel({
              employeeId: oCookies["employeeId"],
              plant: oCookies["plant"],
            }),
            "appModel",
          );
        }
      },

      // ── GET /api/productionconfirmation/prodorderconfirmlistall/:plant/:sessionId/:employeeId
      _fetchOrderList: function () {
        var o = this._getSessionParams();
        var oModel = this.getView().getModel("listModel");
        var sUrl =
          Base_url +
          "/api/productionconfirmation/prodorderconfirmlistall/" +
          encodeURIComponent(o.plant) +
          "/" +
          encodeURIComponent(o.sessionId) +
          "/" +
          encodeURIComponent(o.employeeId);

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
            console.log("Order confirm list:", aItems);
            // Hide job cards that have no confirmation yet
            aItems = aItems.filter(function (oItem) {
              return (
                oItem.npToConfirmation &&
                (oItem.npToConfirmation.results || []).length > 0
              );
            });
            oModel.setProperty("/items", aItems);
            oModel.setProperty("/busy", false);
          },
          error: function (oErr) {
            oModel.setProperty("/busy", false);
            var sMsg =
              (oErr.responseJSON &&
                (oErr.responseJSON.message || oErr.responseJSON.error)) ||
              "Failed to load order list.";
            sapShowError(oErr, sMsg);
          },
        });
      },

      onExit: function () {
        if (this._oSessionCheckTimer) {
          clearInterval(this._oSessionCheckTimer);
        }
      },

      // ── Cookie / session helpers ───────────────────────────────────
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

      _getSessionParams: function () {
        var oCookies = this._parseCookies();
        return {
          employeeId: oCookies["employeeId"],
          plant: oCookies["plant"],
          sessionId: oCookies["sessionId"],
        };
      },

      // ── Session enforcement (redirects to login if cookies missing) ──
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
        var bAuthorized = aAppIds.indexOf("order_conf_list") !== -1;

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

      // ── Periodic session validity check ─────────────────────────────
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

      // ── Logout ──────────────────────────────────────────────────────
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
              if (this._oSessionCheckTimer) {
                clearInterval(this._oSessionCheckTimer);
              }
              ["employeeId", "sessionId", "plant", "appIds"].forEach(function (sKey) {
                document.cookie =
                  sKey + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/";
              });
              window.location.href = Login_Url;
            }
          }.bind(this),
        });
      },
    });
  },
);
