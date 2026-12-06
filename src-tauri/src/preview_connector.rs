use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewWindow};

use crate::diagnostics::log_error;

const CONNECTOR_UPDATED_EVENT: &str = "history-preview-connector-updated";

pub(crate) fn publish_changed_frames(app: &AppHandle, label: &str) {
    match label {
        "main" => publish_frame(app, "main", "preview"),
        "preview" => {
            publish_frame(app, "main", "preview");
            publish_frame(app, "preview", "preview-detail");
        }
        "preview-detail" => publish_frame(app, "preview", "preview-detail"),
        _ => {}
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Edge {
    Left,
    Right,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct ConnectorFrame {
    edge: Edge,
    source_offset_y: f64,
    height: f64,
}

#[derive(Clone, Copy)]
struct WindowGeometry {
    origin: PhysicalPosition<i32>,
    width: u32,
    height: u32,
    scale: f64,
}

impl WindowGeometry {
    fn read(window: &WebviewWindow) -> tauri::Result<Self> {
        let size = window.inner_size()?;
        Ok(Self {
            origin: window.inner_position()?,
            width: size.width,
            height: size.height,
            scale: window.scale_factor()?,
        })
    }
}

fn connector_frame(source: WindowGeometry, preview: WindowGeometry) -> Option<ConnectorFrame> {
    if source.scale <= 0.0 || (source.scale - preview.scale).abs() > f64::EPSILON {
        return None;
    }

    let source_left = f64::from(source.origin.x);
    let preview_left = f64::from(preview.origin.x);
    // A physical pixel of rounding is possible at fractional display scales.
    let edge = if (preview_left - source_left - f64::from(source.width)).abs() <= 1.0 {
        Edge::Left
    } else if (source_left - preview_left - f64::from(preview.width)).abs() <= 1.0 {
        Edge::Right
    } else {
        return None;
    };

    Some(ConnectorFrame {
        edge,
        source_offset_y: (f64::from(source.origin.y) - f64::from(preview.origin.y)) / preview.scale,
        height: f64::from(preview.height) / preview.scale,
    })
}

#[derive(Serialize, Clone)]
struct FrameUpdate<'a> {
    kind: &'static str,
    frame: Option<&'a ConnectorFrame>,
}

pub(crate) fn publish_frame(app: &AppHandle, source_label: &str, preview_label: &str) {
    let Some(preview) = app.get_webview_window(preview_label) else {
        return;
    };
    if !preview.is_visible().unwrap_or(false) {
        return;
    }

    let frame = app.get_webview_window(source_label).and_then(|source| {
        let result = WindowGeometry::read(&source).and_then(|source| {
            WindowGeometry::read(&preview).map(|target| connector_frame(source, target))
        });
        match result {
            Ok(frame) => frame,
            Err(_) => {
                log_error(app, "preview", "connector_geometry_unavailable");
                None
            }
        }
    });

    if preview
        .emit_to(
            preview_label,
            CONNECTOR_UPDATED_EVENT,
            FrameUpdate {
                kind: "frame",
                frame: frame.as_ref(),
            },
        )
        .is_err()
    {
        log_error(app, "preview", "connector_geometry_emit_failed");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn window(x: i32, y: i32, width: u32, scale: f64) -> WindowGeometry {
        WindowGeometry {
            origin: PhysicalPosition::new(x, y),
            width,
            height: 380,
            scale,
        }
    }

    #[test]
    fn the_tip_follows_the_source_edge_and_uses_logical_vertical_offsets() {
        let source = window(-960, 250, 640, 2.0);
        let right = connector_frame(source, window(-320, 190, 608, 2.0)).unwrap();
        assert_eq!(
            right,
            ConnectorFrame {
                edge: Edge::Left,
                source_offset_y: 30.0,
                height: 190.0
            }
        );
        let left = connector_frame(source, window(-1567, 280, 608, 2.0)).unwrap();
        assert_eq!(
            left,
            ConnectorFrame {
                edge: Edge::Right,
                source_offset_y: -15.0,
                height: 190.0
            }
        );
    }

    #[test]
    fn overlapping_detached_and_mixed_scale_frames_have_no_tip() {
        let source = window(100, 80, 640, 2.0);
        assert_eq!(connector_frame(source, window(724, 80, 608, 2.0)), None);
        assert_eq!(connector_frame(source, window(748, 80, 608, 2.0)), None);
        assert_eq!(connector_frame(source, window(740, 80, 608, 1.0)), None);
    }
}
