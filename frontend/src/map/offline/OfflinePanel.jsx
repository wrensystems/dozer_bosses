import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  deletePack,
  getAvailablePack,
  getPackStatus,
  installPack,
  subscribePackChanges,
} from "./pack.js";
import { ensureMapWorkerReady, mapWorkerSupport } from "./worker.js";
import "./offline.css";

const size = (bytes) =>
  bytes == null
    ? "Unknown size"
    : new Intl.NumberFormat("en-CA", { maximumFractionDigits: 2 }).format(
        bytes / 1000000,
      ) + " MB";
const label = {
  preparing: "Preparing map",
  downloading: "Downloading",
  validating: "Checking integrity",
  activating: "Activating map",
};
export default function OfflinePanel() {
  const [online, setOnline] = useState(navigator.onLine),
    [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null),
    [available, setAvailable] = useState(null);
  const [progress, setProgress] = useState(null),
    [error, setError] = useState(""),
    [confirmDelete, setConfirmDelete] = useState(false);
  const [catalogError, setCatalogError] = useState(false),
    [removing, setRemoving] = useState(false);
  const [revision, refresh] = React.useReducer((n) => n + 1, 0);
  const transfer = useRef(null),
    dialog = useRef(null);
  const support = mapWorkerSupport();
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    if (!support.supported) return;
    let mounted = true,
      sequence = 0;
    const read = async () => {
      const seq = ++sequence;
      try {
        const data = await getPackStatus();
        if (mounted && seq === sequence) setStatus(data);
      } catch {
        if (mounted) setError("Device storage could not be read.");
      }
    };
    read();
    const unsubscribe = subscribePackChanges(read);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [support.supported, revision]);
  useEffect(() => {
    if (!support.supported || !online) return;
    const c = new AbortController();
    ensureMapWorkerReady().catch(() => {}); // The download action verifies readiness again and displays errors.
    getAvailablePack({ signal: c.signal })
      .then((info) => {
        if (!c.signal.aborted) {
          setAvailable(info);
          setCatalogError(false);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setCatalogError(true);
      });
    return () => c.abort();
  }, [online, support.supported, revision]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  useEffect(() => () => transfer.current?.abort(), []);
  async function download() {
    if (transfer.current || removing) return;
    const c = new AbortController();
    transfer.current = c;
    setError("");
    setConfirmDelete(false);
    setProgress({ phase: "preparing" });
    try {
      await installPack({ signal: c.signal, onProgress: setProgress });
    } catch (e) {
      setError(
        c.signal.aborted
          ? "Download cancelled."
          : e.name === "QuotaExceededError"
            ? "Device storage is full. Free some space and retry."
            : e.message || "The map download failed.",
      );
    } finally {
      transfer.current = null;
      setProgress(null);
      refresh();
    }
  }
  async function remove() {
    setRemoving(true);
    setError("");
    try {
      await deletePack();
      setConfirmDelete(false);
    } catch (e) {
      setError(e.message || "Could not remove map.");
    } finally {
      setRemoving(false);
      refresh();
    }
  }
  const active = status?.active;
  const healthy = status?.state === "installed";
  const stateText = !support.supported
    ? "Offline installation unavailable"
    : !status
      ? "Checking offline map…"
      : healthy
        ? "Map downloaded"
        : status.state === "incomplete"
          ? "Map needs repair"
          : "Map not downloaded";
  const update = healthy && available && available.version !== active?.version;
  const close = useCallback(() => {
    setOpen(false);
    setConfirmDelete(false);
  }, []);
  return (
    <div className="offline-map-tools">
      <span data-testid="map-offline-status" role="status">
        <i className={online ? "network-up" : "network-down"} />
        {online ? "Online" : "Offline"} ·{" "}
        {progress ? label[progress.phase] : stateText}
      </span>
      <button
        className="offline-open"
        onClick={() => {
          setError("");
          refresh();
          setOpen(true);
        }}
      >
        {healthy || progress ? "Offline map" : "Download Alberta Map"}
      </button>
      <dialog
        ref={dialog}
        onCancel={close}
        onClose={close}
        aria-labelledby="offline-title"
      >
        <div className="offline-heading">
          <h2 id="offline-title">Offline Alberta map</h2>
          <button aria-label="Close offline map settings" onClick={close}>
            ×
          </button>
        </div>
        <p>
          Save Alberta geography, community search and wildfire history on this
          device. Official reports show their last successful retrieval
          separately.
        </p>
        <dl>
          <dt>Connection</dt>
          <dd>{online ? "Online" : "Offline"}</dd>
          <dt>Map status</dt>
          <dd>{stateText}</dd>
          {(available || active) && (
            <>
              <dt>Download size</dt>
              <dd>
                {size((available || active).archiveBytes)} (
                {(available || active).archiveBytes.toLocaleString()} bytes)
              </dd>
            </>
          )}
          {active && (
            <>
              <dt>Installed version</dt>
              <dd>{active.version}</dd>
              <dt>Map data stored</dt>
              <dd>
                {size(active.bytes)} ({active.bytes.toLocaleString()} bytes)
              </dd>
            </>
          )}
        </dl>
        {!support.supported && <p role="status">{support.reason}</p>}
        {catalogError && online && (
          <p role="status">
            The download catalogue is unavailable. Retry when connected.
          </p>
        )}
        {status?.state === "incomplete" && (
          <p role="status">
            Some map files are missing. Download again to repair this copy.
          </p>
        )}
        {progress && (
          <div role="status">
            <b>{label[progress.phase] || "Installing map"}…</b>
            <progress
              aria-label="Map download progress"
              max={
                progress.phase === "validating"
                  ? progress.totalAssets || 1
                  : progress.totalBytes || 1
              }
              value={
                progress.phase === "validating"
                  ? progress.completedAssets
                  : progress.receivedBytes
              }
            />
            {progress.phase === "downloading" && (
              <small>
                {size(progress.receivedBytes)} of {size(progress.totalBytes)}
              </small>
            )}
            {progress.phase === "validating" && (
              <small>
                {progress.completedAssets} of {progress.totalAssets} files
                checked
              </small>
            )}
          </div>
        )}
        {error && (
          <p className="offline-error" role="alert">
            {error}
          </p>
        )}
        <div className="offline-actions">
          {progress ? (
            <button
              onClick={() => transfer.current?.abort()}
              disabled={progress.phase === "activating"}
            >
              Cancel download
            </button>
          ) : (
            (!healthy || update) && (
              <button
                disabled={!online || !support.supported || removing}
                onClick={download}
              >
                {error
                  ? "Retry download"
                  : update
                    ? "Update Alberta Map"
                    : status?.state === "incomplete"
                      ? "Repair Alberta Map"
                      : "Download map to device"}
              </button>
            )
          )}
          {active && !progress && (
            <button
              className="offline-secondary"
              disabled={removing}
              onClick={() =>
                confirmDelete ? remove() : setConfirmDelete(true)
              }
            >
              {confirmDelete ? "Confirm removal" : "Remove downloaded map"}
            </button>
          )}
          {confirmDelete && (
            <button
              className="offline-secondary"
              onClick={() => setConfirmDelete(false)}
            >
              Keep map
            </button>
          )}
        </div>
        <details>
          <summary>Offline coverage and licences</summary>
          <p>
            Includes the Alberta response map, hospital reference, four
            historical events and provincial seasons. The separate Fort McMurray
            simulation uses online assets.
          </p>
          <a href="/map/licences.html">Offline sources and licences</a>
        </details>
      </dialog>
    </div>
  );
}
