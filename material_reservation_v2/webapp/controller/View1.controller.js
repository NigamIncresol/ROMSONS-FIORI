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
    const Print_Url = "http://localhost:9011/index.html";

    //Internal URLs
    // const Login_Url = "https://romsonsfiori.incresol.com/LoginApp/index.html";
    // const Print_Url =
    //   "https://romsonsfiori.incresol.com/DocumentCenter/index.html";

    // Production URLs
    // const Login_Url = "https://webapps.romsons.com/LoginApp/index.html";
    // const Print_Url = "https://webapps.romsons.com/DocumentCenter/index.html";

    const ngrokHeaders = {
      "ngrok-skip-browser-warning": "69420",
      "x-rk-appid": "reservation_create",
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

    return Controller.extend("materialreservationv2.controller.View1", {
      // ─────────────────────────────────────────────────────────────
      // LIFECYCLE
      // ─────────────────────────────────────────────────────────────
      onInit: function () {
        this.getView().attachAfterRendering(
          function () {
            var sImageUrl = sap.ui.require.toUrl(
              "materialreservationv2/images/logoNew.svg",
            );
            this.byId("logoImage").setSrc(sImageUrl);
            // Auto-focus physical scanner input
            var that = this;
            setTimeout(function () {
              var oScanInput = that.byId("qrScanInput");
              if (oScanInput) { oScanInput.focus(); }
            }, 300);
          }.bind(this),
        );

        // Default qty rule — overwritten when qtyrules API responds
        this._qtyRule = { noLimit: false, tolPct: 0 };

        this.getView().setModel(
          new JSONModel({
            employeeId: "",
            plant: "",
            orderId: "",
            searchOrderId: "",
            orderLoaded: false,
            qtyRule: { noLimit: false, tolPct: 0 },
          }),
          "appModel",
        );

        setTimeout(
          function () {
            var oCookies = this._parseCookies();
            var sQueryOrder = this._getQueryParam("order");
            this._sOrderId = sQueryOrder;

            var oAppModel = this.getView().getModel("appModel");
            oAppModel.setProperty("/employeeId", oCookies["employeeId"] || "");
            oAppModel.setProperty("/plant", oCookies["plant"] || "");
            oAppModel.setProperty("/orderId", sQueryOrder || "");
            oAppModel.setProperty("/searchOrderId", sQueryOrder || "");

            if (this._enforceSession()) {
              this._startSessionCheck();
              if (sQueryOrder) {
                this._loadMaterialRequests();
              }
            }

            // Fetch qty rules for the logged-in employee
            var sEmpId = oCookies["employeeId"] || "";
            var sSesId = oCookies["sessionId"] || "";
            $.ajax({
              url: Base_url + "/api/employeeinfo/qtyrules/" + encodeURIComponent(sEmpId) + "/" + encodeURIComponent(sSesId),
              method: "GET",
              headers: Object.assign({}, ngrokHeaders, { appid: "reservation_create" }),
              contentType: "application/json",
              success: function (oResponse) {
                console.log("qtyrules response:", oResponse);
                var aResults = (oResponse && oResponse.results) || [];
                var oRule = aResults.find(function (r) { return r.CheckId === "RES_BOM"; });
                if (oRule) {
                  this._qtyRule = {
                    noLimit: oRule.NoLimit === "X",
                    tolPct: parseFloat(oRule.TolPct) || 0,
                  };
                  this.getView().getModel("appModel").setProperty("/qtyRule", this._qtyRule);
                }
              }.bind(this),
              error: function (oXHR) {
                console.error("qtyrules error:", oXHR.status, oXHR.responseText);
              },
            });
          }.bind(this),
          300,
        );
      },

      // ─────────────────────────────────────────────────────────────
      // DATA LOADING
      // ─────────────────────────────────────────────────────────────

      _loadMaterialRequests: function () {
        var oCookies = this._parseCookies();
        var sEmployeeId = oCookies["employeeId"];
        var sPlant = oCookies["plant"];
        var sSessionId = oCookies["sessionId"];
        var sOrderId = this._sOrderId;

        if (!sOrderId) {
          MessageToast.show("No production order specified.");
          return;
        }

        console.log("Loading materials for order:", sOrderId);

        var sUrl =
          Base_url +
          "/api/materials/prodOrderMatList/" +
          sEmployeeId +
          "/" +
          sPlant +
          "/" +
          sSessionId +
          "/" +
          sOrderId;

        this.byId("dynamicPage").setBusy(true);

        $.ajax({
          url: sUrl,
          method: "GET",
          headers: ngrokHeaders,
          contentType: "application/json",
          success: function (oResponse) {
            console.log("Material request response:", oResponse);
            this.getView()
              .getModel("appModel")
              .setProperty("/orderLoaded", true);
            var oOrder = oResponse.result || oResponse || {};
            var aComponents =
              (oOrder.npToComponents && oOrder.npToComponents.results) || [];

            // Prefill pendReq, selection, pending/completed state
            var oQtyRule = this._qtyRule || { noLimit: false, tolPct: 0 };
            aComponents.forEach(function (oItem) {
              var fPendReq =
                (parseFloat(oItem.reqQuan) || 0) -
                (parseFloat(oItem.reservationQty) || 0);
              fPendReq = Math.max(0, parseFloat(fPendReq.toFixed(3)));
              oItem.pendReq = String(fPendReq);
              oItem.selected = true;
              oItem.isPending = parseFloat(oItem.reqQuan) !== parseFloat(oItem.reservationQty);
              // qty rule caps
              if (oQtyRule.noLimit) {
                oItem.inputEnabled = true;
                oItem.maxQty = Infinity;
              } else {
                oItem.inputEnabled = oItem.isPending;
                oItem.maxQty = oQtyRule.tolPct > 0
                  ? parseFloat((fPendReq * (1 + oQtyRule.tolPct / 100)).toFixed(3))
                  : fPendReq;
              }
            });

            // After a submit, keep the locations the user had chosen
            var oRestore = this._oRestore;
            this._oRestore = null;
            if (oRestore && oRestore.order === oOrder.order) {
              aComponents.forEach(function (oItem) {
                var sKey = this._itemKey(oItem);
                if (Object.prototype.hasOwnProperty.call(oRestore.slocs, sKey)) {
                  oItem.issueStorlc = oRestore.slocs[sKey];
                }
              }, this);
            } else {
              oRestore = null;
            }

            var oMaterialsModel = new JSONModel({
              order: oOrder,
              items: aComponents,
              groups: [],
              grouped: false,
            });
            this.getView().setModel(oMaterialsModel, "materialsModel");

            if (oRestore && oRestore.grouped) {
              this.onGroupByLocation();
            }
          }.bind(this),
          error: function (oXHR) {
            this.getView()
              .getModel("appModel")
              .setProperty("/orderLoaded", false);
            sapShowError(oXHR, "Could not load material requests. Please try again.");
          }.bind(this),
          complete: function () {
            this.byId("dynamicPage").setBusy(false);
          }.bind(this),
        });
      },

      // ─────────────────────────────────────────────────────────────
      // ISSUE STORAGE LOCATION & GROUPING
      // ─────────────────────────────────────────────────────────────

      /** Value help for a row's issue storage location (appid reservation_list, helpid storage_locations). */
      onIssueSlocValueHelp: function (oEvent) {
        var that = this;
        var oContext = oEvent.getSource().getBindingContext("materialsModel");
        var oCookies = this._parseCookies();
        sapValueHelp({
          view: this.getView(),
          title: "Issue SLoc",
          request: sapF4Request(Base_url +
              "/api/f4/reservation_list/storage_locations?" +
              $.param({
                empid: oCookies["employeeId"],
                sesid: oCookies["sessionId"],
                plant: oCookies["plant"],
              }),
            Object.assign({}, ngrokHeaders, { "x-rk-appid": "reservation_list" })),
          onSelect: function (oItem, oRow) {
            oContext
              .getModel()
              .setProperty(oContext.getPath() + "/issueStorlc", oItem.key);
          },
        });
      },

      onIssueSlocChange: function (oEvent) {
        var oInput = oEvent.getSource();
        var oContext = oInput.getBindingContext("materialsModel");
        var sValue = (oEvent.getParameter("value") || "").trim().toUpperCase();
        oContext.getModel().setProperty(oContext.getPath() + "/issueStorlc", sValue);
      },

      onGroupByLocation: function () {
        var oModel = this.getView().getModel("materialsModel");
        var oOrder = oModel.getProperty("/order");
        var oGroupMap = {};
        oModel.getProperty("/items").forEach(function (oItem) {
          var sKey = oItem.issueStorlc || "—";
          if (!oGroupMap[sKey]) {
            oGroupMap[sKey] = { storageLocation: sKey, items: [] };
          }
          oItem.showItem = oItem.isPending;
          oGroupMap[sKey].items.push(oItem);
        });

        var aGroups = Object.keys(oGroupMap).map(function (k) {
          var oGroup = oGroupMap[k];
          var nPending = oGroup.items.filter(function (o) { return o.isPending; }).length;
          oGroup.activeTab = "pending";
          oGroup.pendingCount = nPending;
          oGroup.completedCount = oGroup.items.length - nPending;
          oGroup.selected = oGroup.items.every(function (o) { return o.selected; });
          // canSubmit: true only if at least one selected item has pendReq > 0
          oGroup.canSubmit = oGroup.items.some(function (o) {
            return o.selected && parseFloat(o.pendReq) > 0;
          });
          // disable submit if this issue location is the same as the order's receiving location
          oGroup.isReceivingLoc = (oGroup.storageLocation === (oOrder.receivingSloc || ""));
          return oGroup;
        });

        oModel.setProperty("/groups", aGroups);
        oModel.setProperty("/grouped", true);
        oModel.refresh(true);
      },

      onUngroup: function () {
        var oModel = this.getView().getModel("materialsModel");
        oModel.setProperty("/grouped", false);
        oModel.setProperty("/groups", []);
      },

      _itemKey: function (oItem) {
        return [oItem.item, oItem.component, oItem.operation].join("|");
      },

      _reloadAfterSubmit: function () {
        var oData = this.getView().getModel("materialsModel").getData();
        var mSlocs = {};
        oData.items.forEach(function (oItem) {
          mSlocs[this._itemKey(oItem)] = oItem.issueStorlc;
        }, this);
        this._oRestore = { order: oData.order.order, slocs: mSlocs, grouped: oData.grouped };
        this._loadMaterialRequests();
      },

      onMaterialTabSelect: function (oEvent) {
        var sKey = oEvent.getParameter("item").getKey();
        var oGroupContext = oEvent.getSource().getBindingContext("materialsModel");
        var oModel = this.getView().getModel("materialsModel");
        var sGroupPath = oGroupContext.getPath();
        var aItems = oModel.getProperty(sGroupPath + "/items");
        var bShowPending = sKey === "pending";
        aItems.forEach(function (oItem, i) {
          oModel.setProperty(
            sGroupPath + "/items/" + i + "/showItem",
            bShowPending ? oItem.isPending : !oItem.isPending
          );
        });
        oModel.setProperty(sGroupPath + "/activeTab", sKey);
      },

      _updateGroupCanSubmit: function (oModel, sGroupPath) {
        var aItems = oModel.getProperty(sGroupPath + "/items");
        var bCanSubmit = aItems.some(function (o) {
          return o.selected && parseFloat(o.pendReq) > 0;
        });
        oModel.setProperty(sGroupPath + "/canSubmit", bCanSubmit);
      },

      onSelectAllItems: function (oEvent) {
        var bSelected = oEvent.getParameter("selected");
        var oGroupContext = oEvent
          .getSource()
          .getBindingContext("materialsModel");
        var oModel = this.getView().getModel("materialsModel");
        var sGroupPath = oGroupContext.getPath();
        var aItems = oModel.getProperty(sGroupPath + "/items");
        aItems.forEach(function (oItem, i) {
          oModel.setProperty(
            sGroupPath + "/items/" + i + "/selected",
            bSelected,
          );
        });
        oModel.setProperty(sGroupPath + "/selected", bSelected);
        this._updateGroupCanSubmit(oModel, sGroupPath);
      },

      onSelectItem: function (oEvent) {
        var bSelected = oEvent.getParameter("selected");
        var oItemContext = oEvent
          .getSource()
          .getBindingContext("materialsModel");
        var oModel = this.getView().getModel("materialsModel");
        oModel.setProperty(oItemContext.getPath() + "/selected", bSelected);

        var sItemPath = oItemContext.getPath();
        var sGroupPath = sItemPath.substring(0, sItemPath.indexOf("/items"));
        var aItems = oModel.getProperty(sGroupPath + "/items");
        var bAllSelected = aItems.every(function (o) {
          return o.selected;
        });
        oModel.setProperty(sGroupPath + "/selected", bAllSelected);
        this._updateGroupCanSubmit(oModel, sGroupPath);
      },

      onTargetQtyChange: function (oEvent) {
        var oInput = oEvent.getSource();
        var oContext = oInput.getBindingContext("materialsModel");
        var fEntered = parseFloat(oEvent.getParameter("value")) || 0;
        var oQtyRule = this._qtyRule || { noLimit: false, tolPct: 0 };
        var fMaxQty = parseFloat(oContext.getProperty("maxQty"));
        if (isNaN(fMaxQty)) { fMaxQty = Infinity; }

        var sItemPath = oContext.getPath();
        var sGroupPath = sItemPath.substring(0, sItemPath.indexOf("/items"));
        this._updateGroupCanSubmit(oContext.getModel(), sGroupPath);

        if (!oQtyRule.noLimit && fEntered > fMaxQty) {
          oInput.setValueState("Error");
          var sPct = oQtyRule.tolPct > 0 ? " (pending + " + oQtyRule.tolPct + "% tolerance)" : " (pending qty)";
          oInput.setValueStateText("Target Qty cannot exceed " + fMaxQty + sPct);
          oInput.setValue("");
          oContext.getModel().setProperty(oContext.getPath() + "/pendReq", "");
        } else if (fEntered < 0) {
          oInput.setValueState("Error");
          oInput.setValueStateText("Target Qty cannot be negative.");
          oInput.setValue("");
          oContext.getModel().setProperty(oContext.getPath() + "/pendReq", "");
        } else {
          oInput.setValueState("None");
          oInput.setValueStateText("");
        }
      },

      onSubmitRequest: function (oEvent) {
        var that = this;
        var oCookies = this._parseCookies();
        var oOrder = this.getView()
          .getModel("materialsModel")
          .getProperty("/order");

        // Get the group (items for this storage location) from the binding context
        var oGroup = oEvent
          .getSource()
          .getBindingContext("materialsModel")
          .getObject();

        var aSelectedItems = oGroup.items.filter(function (oItem) {
          return oItem.selected;
        });

        if (!aSelectedItems.length) {
          MessageBox.warning(
            "Please select at least one item before submitting.",
            {
              title: "No Items Selected",
            },
          );
          return;
        }

        var oPayload = {
          order: oOrder.order,
          employeeId: oCookies["employeeId"] || "",
          sessionId: oCookies["sessionId"] || "",
          plant: oCookies["plant"] || "",
          npToComponents: aSelectedItems.map(function (oItem) {
            return {
              employeeId: oItem.employeeId || "",
              materialDesc: oItem.materialDesc || "",
              receivStorlc: oItem.receivStorlc || "",
              plant: oItem.plant || "",
              sessionId: oItem.sessionId || "",
              item: oItem.item || "",
              order: oItem.order || "",
              component: oItem.component || "",
              operation: oItem.operation || "",
              reqQuan: oItem.reqQuan || "0",
              baseUom: oItem.baseUom || "",
              wdranQuan: oItem.wdranQuan || "0",
              stockSf: oItem.stockSf || "0",
              stockSrc: oItem.stockSrc || "0",
              pendReq: oItem.pendReq || "0",
              issueStorlc: oItem.issueStorlc || "",
            };
          }),
        };

        console.log("📤 Submitting material request:", oPayload);

        var oButton = oEvent.getSource();
        oButton.setBusy(true);
        sap.ui.core.BusyIndicator.show(0);

        $.ajax({
          url: Base_url + "/api/materials/requestMaterials",
          method: "POST",
          headers: ngrokHeaders,
          contentType: "application/json",
          data: JSON.stringify(oPayload),
          success: function (oResponse) {
            console.log("✅ Submit response:", oResponse);
            var sMessage = "Material request submitted successfully.";
            var sReservationNumber = "";
            try {
              var oMsg =
                typeof oResponse.message === "string"
                  ? JSON.parse(oResponse.message)
                  : oResponse.message;
              if (oMsg && oMsg.message) {
                sMessage = oMsg.message;
              }
            } catch (e) {
              /* keep default */
            }
            var oMatch = sMessage.match(/\d+/);
            if (oMatch) {
              sReservationNumber = oMatch[0];
            }
            var sPrintUrl =
              Print_Url +
              "?doctype=requisition&reservationNumber=" +
              encodeURIComponent(sReservationNumber);
            var oSuccessDialog = new Dialog({
              title: "Request Submitted",
              type: "Message",
              state: "Success",
              content: new Text({ text: sMessage }),
              beginButton: new Button({
                text: "OK",
                type: "Emphasized",
                press: function () {
                  oSuccessDialog.close();
                  that._reloadAfterSubmit();
                },
              }),
              endButton: new Button({
                text: "Print Slip",
                type: "Success",
                icon: "sap-icon://print",
                press: function () {
                  oSuccessDialog.close();
                  that._reloadAfterSubmit();
                  window.open(sPrintUrl, "_blank");
                },
              }),
              afterClose: function () {
                oSuccessDialog.destroy();
              },
            });
            oSuccessDialog.open();
          },
          error: function (xhr) {
            console.error("❌ Submit failed:", xhr);
            var sMessage = "Failed to submit request. Please try again.";
            try {
              var oError = JSON.parse(xhr.responseText);
              var oErrorDetail = oError.error && oError.error.error;
              if (oErrorDetail) {
                var sMain = oErrorDetail.message && oErrorDetail.message.value;
                var aDetails =
                  (oErrorDetail.innererror &&
                    oErrorDetail.innererror.errordetails) ||
                  [];
                var aErrorMsgs = aDetails
                  .filter(function (d) {
                    return d.severity === "error" && d.message;
                  })
                  .map(function (d) {
                    return d.message;
                  });
                sMessage = sMain || oError.message || sMessage;
                if (aErrorMsgs.length) {
                  sMessage += "\n\n" + aErrorMsgs.join("\n");
                }
              } else if (oError.message) {
                sMessage = oError.message;
              }
            } catch (e) {
              /* non-JSON response, keep default message */
            }
            sapShowError(xhr, sMessage, { title: "Request Failed" });
          },
          complete: function () {
            oButton.setBusy(false);
            sap.ui.core.BusyIndicator.hide();
          },
        });
      },

      // ─────────────────────────────────────────────────────────────
      // SESSION GUARD
      // ─────────────────────────────────────────────────────────────

      /**
       * Checks every 20 seconds whether the session cookies still exist.
       * If any required cookie is missing, shows the session-expired dialog
       * and clears the interval so only one dialog ever appears.
       */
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
        var bAuthorized = aAppIds.indexOf("reservation_create") !== -1;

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
      // FORMATTERS
      // ─────────────────────────────────────────────────────────────

      formatSingleDate: function (sDate) {
        var m = /\/Date\((\d+)\)\//.exec(sDate || "");
        if (!m) {
          return "—";
        }
        var d = new Date(parseInt(m[1], 10));
        var aMonths = [
          "Jan",
          "Feb",
          "Mar",
          "Apr",
          "May",
          "Jun",
          "Jul",
          "Aug",
          "Sep",
          "Oct",
          "Nov",
          "Dec",
        ];
        return (
          d.getDate() + " " + aMonths[d.getMonth()] + " " + d.getFullYear()
        );
      },

      formatQty: function (sVal) {
        var f = parseFloat(sVal);
        if (isNaN(f)) return sVal || "—";
        return f.toLocaleString("en-IN", {
          minimumFractionDigits: 0,
          maximumFractionDigits: 3,
        });
      },

      formatDuration: function (s) {
        var m = /PT(\d+)H(\d+)M(\d+)S/.exec(s || "");
        if (!m) return s || "—";
        return m[1].padStart(2, "0") + ":" + m[2].padStart(2, "0") + ":" + m[3].padStart(2, "0");
      },

      formatStatusState: function (sColorCode) {
        switch ((sColorCode || "").toUpperCase()) {
          case "GREEN":
            return "Success";
          case "RED":
            return "Error";
          case "YELLOW":
          case "ORANGE":
            return "Warning";
          case "BLUE":
            return "Information";
          default:
            return "None";
        }
      },

      // ─────────────────────────────────────────────────────────────
      // ACTION HANDLERS
      // ─────────────────────────────────────────────────────────────

      /**
       * Confirms logout with the user, clears all session cookies,
       * then redirects to the login page.
       */

      onQrScanSubmit: function (oEvent) {
        var that = this;
        var oInput = oEvent.getSource();
        var sRaw = (oInput.getValue() || "").trim();

        // Always clear and refocus the scan input
        var fnReset = function () {
          oInput.setValue("");
          oInput.focus();
        };

        if (!sRaw) {
          fnReset();
          return;
        }

        var oData;
        try {
          oData = JSON.parse(sRaw);
        } catch (e) {
          MessageBox.error(
            "Invalid QR code scanned. Expected JSON format: {\"Order No\":\"...\"}",
            { title: "Invalid QR Code", onClose: fnReset }
          );
          return;
        }

        var sOrderNo = (oData["Order No"] || "").trim();
        if (!sOrderNo) {
          MessageBox.error(
            "QR code is missing the required \"Order No\" field.",
            { title: "Invalid QR Code", onClose: fnReset }
          );
          return;
        }

        // Map fields to filters and auto-apply
        var oAppModel = that.getView().getModel("appModel");
        oAppModel.setProperty("/searchOrderId", sOrderNo);
        oAppModel.setProperty("/orderId", sOrderNo);
        oAppModel.setProperty("/orderLoaded", false);
        that._sOrderId = sOrderNo;
        fnReset();
        that._loadMaterialRequests();
      },

      onScanOrder: function () {
        var that = this;
        var oScanner = null;
        var bScanDone = false;

        // Create scanner container div
        var sScanDivId = "mr-qr-reader-" + Date.now();
        var oHTML = new HTML({
          content: "<div id='" + sScanDivId + "' style='width:100%;'></div>",
        });

        var oScanDialog = new Dialog({
          title: "Scan Production Order",
          contentWidth: "320px",
          content: [oHTML],
          endButton: new Button({
            text: "Cancel",
            press: function () {
              oScanDialog.close();
            },
          }),
          afterOpen: function () {
            oScanner = new Html5Qrcode(sScanDivId);
            oScanner
              .start(
                { facingMode: "environment" },
                { fps: 10, qrbox: { width: 250, height: 150 } },
                function (sDecodedText) {
                  if (bScanDone) return;
                  bScanDone = true;

                  oScanner
                    .stop()
                    .then(function () {
                      oScanDialog.close();

                      try {
                        var oData = JSON.parse(sDecodedText);
                        var sOrderNo = (oData["Order No"] || "").trim();
                        if (!sOrderNo) {
                          MessageBox.error(
                            'Invalid QR scanned. Expected format: {"Order No":"..."}',
                            { title: "Invalid QR Code" },
                          );
                          return;
                        }
                        var oAppModel = that.getView().getModel("appModel");
                        oAppModel.setProperty("/searchOrderId", sOrderNo);
                        oAppModel.setProperty("/orderId", sOrderNo);
                        oAppModel.setProperty("/orderLoaded", false);
                        that._sOrderId = sOrderNo;
                        that._loadMaterialRequests();
                      } catch (e) {
                        // Not valid JSON — wrong QR/barcode scanned
                        MessageBox.error(
                          "Invalid QR scanned. Please scan a valid Production Order QR code.",
                          { title: "Invalid QR Code" },
                        );
                      }
                    })
                    .catch(function () {
                      oScanDialog.close();
                    });
                },
                function () {
                  /* scan error — keep trying */
                },
              )
              .catch(function (sErr) {
                MessageBox.error("Camera could not be started: " + sErr, {
                  title: "Scanner Error",
                });
                oScanDialog.close();
              });
          },
          afterClose: function () {
            if (oScanner) {
              oScanner.stop().catch(function () {});
            }
            oScanDialog.destroy();
          },
        });

        oScanDialog.open();
      },

      onOrderValueHelp: function () {
        var that = this;
        var oCookies = this._parseCookies();
        sapValueHelp({
          view: this.getView(),
          title: "Select Production Order",
          request: sapF4Request(Base_url +
              "/api/f4/reservation_create/orders_for_reservation?" +
              $.param({
                empid: oCookies["employeeId"],
                sesid: oCookies["sessionId"],
                plant: oCookies["plant"],
              })),
          onSelect: function (oItem, oRow) {
            that.getView().getModel("appModel").setProperty("/searchOrderId", oItem.key);
          },
        });
      },

      onClearFilter: function () {
        var oAppModel = this.getView().getModel("appModel");
        oAppModel.setProperty("/searchOrderId", "");
        oAppModel.setProperty("/orderId", "");
        oAppModel.setProperty("/orderLoaded", false);
        this._sOrderId = "";
        this.getView().setModel(new JSONModel({ groups: [] }), "materialsModel");
        var oQrInput = this.byId("qrScanInput");
        if (oQrInput) { oQrInput.setValue("").focus(); }
      },

      onApplyOrder: function () {
        var oAppModel = this.getView().getModel("appModel");
        var sOrderId = (oAppModel.getProperty("/searchOrderId") || "").trim();
        if (!sOrderId) {
          MessageToast.show("Please enter a Production Order ID.");
          return;
        }
        this._sOrderId = sOrderId;
        oAppModel.setProperty("/orderId", sOrderId);
        oAppModel.setProperty("/orderLoaded", false);
        this._loadMaterialRequests();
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
