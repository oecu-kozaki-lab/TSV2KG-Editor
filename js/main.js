window.onload = function () {

  const viewMap = new ViewMap();
  setupTextareaTabInput(document.getElementById("input"));
  let network = null;   // ViewMap と共有する network
  let updateReady = false;  // 生成済みで未送信のトリプルがあるか

  document.getElementById("saveTsvBtn").onclick = () => {
    const text = document.getElementById("input").value;
    downloadText(text, "tsv2kg.tsv", "text/tab-separated-values");
  };

  // =========================
  // グラフ表示
  // =========================
  document.getElementById("viewBtn").onclick = function () {

    viewMap.setData(
      document.getElementById("input").value.trim()
    );

    viewMap.showMap(
      "mynetwork",

      // map.js 側でノード／エッジが更新されたとき
      function (text) {
        document.getElementById("input").value = text;
      },

      // ★ ViewMap から network を受け取る（完全同期）
      function (net) {
        network = net;

        // 初期レイアウトのみ実行
        network.setOptions({
          physics: {
            enabled: true,
            stabilization: { iterations: 1000 }
          }
        });

        network.once("stabilizationIterationsDone", function () {
          network.setOptions({
            physics: { enabled: false }
          });
        });
      }
    );
  };

  // =========================
  // 自動レイアウト ON / OFF
  // =========================
  const physicsBtn = document.getElementById("physicsBtn");

  if (physicsBtn) {
    physicsBtn.textContent = "自動レイアウト：OFF";
    physicsBtn.dataset.on = "false";

    physicsBtn.addEventListener("click", function () {
      if (!network) return;

      const isOn = this.dataset.on === "true";

      network.setOptions({
        physics: { enabled: !isOn }
      });

      this.dataset.on = (!isOn).toString();
      this.textContent = !isOn
        ? "自動レイアウト：ON"
        : "自動レイアウト：OFF";
    });
  }

  // =========================
  // Triple 生成
  // =========================
  document.getElementById("saveBtn").onclick = async () => {
    const baseIri = document.getElementById("pfx_inp").value;
    const propertyIri = document.getElementById("prop_iri_inp").value;
    const turtlePrefix = document.getElementById("prefix_inp").value;
    const options = readOutputOptions();
    const saveBtn = document.getElementById("saveBtn");

    saveBtn.disabled = true;
    showLoading();
    try {
      ensureMapData(viewMap);
      const predicateMap = options.autoIri
        ? await viewMap.suggestPredicateMap(
            turtlePrefix,
            readPredicateMap()
          )
        : readPredicateMap();
      renderPredicateMap(predicateMap);
      document.getElementById("output").value = viewMap.output(
        baseIri,
        propertyIri,
        turtlePrefix,
        readPredicateMap(),
        options
      );
      updateReady = true;
      refreshResultButtons();
    } finally {
      hideLoading();
      saveBtn.disabled = false;
    }
  };

  // =========================
  // Endpoint 反映
  // =========================
  document.getElementById("updateBtn").onclick = () => {

    const endpoint = document.getElementById("ep_upd_inp").value.trim();
    if (endpoint === "") return;

    const output = document.getElementById("output").value;
    const sparqlPrefix = toSparqlPrefix(
      document.getElementById("prefix_inp").value
    );
    const tripleBody = removeTurtlePrefix(output);

    let query =
      sparqlPrefix +
      "insert data {";

    const graph = document.getElementById("grf_inp").value.trim();

    if (graph !== "") {
      query += "GRAPH <" + graph + "> {";
      query += tripleBody;
      query += "}";
    } else {
      query += tripleBody;
    }

    query += "}";

    const pos = new PostData(endpoint);

    showLoading();
    pos.post(
      query,
      function (message) {
        hideLoading();
        updateReady = false;
        refreshResultButtons();
        alert(message);
      },
      function (message) {
        hideLoading();
        updateReady = false;
        refreshResultButtons();
        alert(message);
      }
    );
  };

  // =========================
  // Turtle ダウンロード
  // =========================
  document.getElementById("downloadBtn").onclick = () => {
    const output = document.getElementById("output").value.trim();
    if (output === "") return;
    downloadText(output + "\n", makeTurtleFileName(), "text/turtle");
  };

  // endpoint が空のときは Endpoint反映 を押せないようにする
  document.getElementById("ep_upd_inp").addEventListener("input", refreshResultButtons);

  function refreshResultButtons() {
    const endpoint = document.getElementById("ep_upd_inp").value.trim();
    const output = document.getElementById("output").value.trim();
    const updateBtn = document.getElementById("updateBtn");
    const downloadBtn = document.getElementById("downloadBtn");

    updateBtn.disabled = !(updateReady && endpoint !== "");
    if (!updateReady) {
      updateBtn.title = "先に「Triple生成」を実行してください";
    } else if (endpoint === "") {
      updateBtn.title = "endpoint を入力すると押せます";
    } else {
      updateBtn.title = "";
    }

    downloadBtn.disabled = output === "";
    downloadBtn.title = downloadBtn.disabled
      ? "先に「Triple生成」を実行してください"
      : "";
  }

  // =========================
  // 初期設定
  // =========================
  document.getElementById("pfx_inp").value = config.prefix;
  document.getElementById("prop_iri_inp").value = config.propertyIri || "";
  document.getElementById("prefix_inp").value = config.turtlePrefix || "";
  document.getElementById("grf_inp").value = config.graph;
  document.getElementById("ep_upd_inp").value = config.endpoint.update || "";
  refreshResultButtons();

  loadTsvFromUrl(document.getElementById("viewBtn"));
};

function setupTextareaTabInput(textarea) {
  if (!textarea) return;

  textarea.addEventListener("keydown", function (e) {
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;

    e.preventDefault();

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    textarea.setRangeText("\t", start, end, "end");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function loadTsvFromUrl(viewBtn) {
  const params = new URLSearchParams(location.search);
  const tsvUrl = params.get("tsv");
  if (!tsvUrl) return;

  try {
    showLoading();
    const response = await fetch(tsvUrl);
    if (!response.ok) {
      throw new Error(response.status + " " + response.statusText);
    }
    document.getElementById("input").value = await response.text();

    if (params.get("view") === "1" || params.get("view") === "true") {
      viewBtn.click();
    }
  } catch (e) {
    alert("TSVファイルを読み込めませんでした: " + tsvUrl + "\n" + e.message);
  } finally {
    hideLoading();
  }
}

function downloadText(text, fileName, mimeType) {
  const blob = new Blob([text], { type: mimeType + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ?tsv= で読み込んだファイル名があれば、拡張子を .ttl にして使う
function makeTurtleFileName() {
  const tsvUrl = new URLSearchParams(location.search).get("tsv");
  if (tsvUrl) {
    const name = tsvUrl.split(/[?#]/)[0].split("/").pop();
    if (name) return name.replace(/\.[^.]*$/, "") + ".ttl";
  }
  return "tsv2kg.ttl";
}

function ensureMapData(viewMap) {
  if (viewMap.data) return;

  viewMap.setData(
    document.getElementById("input").value.trim()
  );
}

function toSparqlPrefix(text) {
  return text
    .split("\n")
    .map(line => line.trim())
    .filter(line => line !== "")
    .map(line => {
      const match = line.match(/^@prefix\s+([A-Za-z][\w-]*:)\s*(<[^>]+>)\s*\.?\s*$/i);
      if (!match) return line + "\n";
      return "PREFIX " + match[1] + " " + match[2] + "\n";
    })
    .join("");
}

function removeTurtlePrefix(text) {
  return text
    .split("\n")
    .filter(line => !line.trim().match(/^@?prefix\s+/i))
    .join("\n");
}

function readPredicateMap() {
  const map = {};
  document.querySelectorAll("#predicateMapTable tbody tr").forEach(row => {
    const label = row.dataset.label;
    const input = row.querySelector("input");
    if (label && input && input.value.trim() !== "") {
      map[label] = input.value.trim();
    }
  });
  return map;
}

function readOutputOptions() {
  return {
    autoIri: document.getElementById("auto_iri_chk").checked,
    outputLabel: document.getElementById("label_out_chk").checked,
    outputPropertyType: document.getElementById("property_type_chk").checked
  };
}

function renderPredicateMap(map) {
  const area = document.getElementById("predicateMapArea");
  const tbody = document.querySelector("#predicateMapTable tbody");
  tbody.innerHTML = "";

  Object.keys(map).forEach(label => {
    const row = document.createElement("tr");
    row.dataset.label = label;

    const labelCell = document.createElement("td");
    labelCell.textContent = label;

    const propertyCell = document.createElement("td");
    const input = document.createElement("input");
    input.type = "text";
    input.value = map[label];
    propertyCell.appendChild(input);

    row.appendChild(labelCell);
    row.appendChild(propertyCell);
    tbody.appendChild(row);
  });

  area.style.display = Object.keys(map).length > 0 ? "flex" : "none";
}

// =========================
// ローディング表示
// =========================
function showLoading() {
  document.getElementById("loadingOverlay").classList.remove("hidden");
  document.body.classList.add("no-scroll");
}

function hideLoading() {
  document.getElementById("loadingOverlay").classList.add("hidden");
  document.body.classList.remove("no-scroll");
}
