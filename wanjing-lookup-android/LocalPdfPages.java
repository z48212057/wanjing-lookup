package io.github.z48212057.wanjinglookup;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;

/** Offline WebView endpoints, served on the asset request thread. */
final class LocalPdfPages {
    private static final String PREFIX = "/media/wanjing/1故事书PDF/";
    private final Context context;
    private PdfRenderer renderer;
    private String currentFile;
    private boolean closed;

    LocalPdfPages(Context context) {
        this.context = context;
    }

    synchronized WebResourceResponse serve(Uri uri, Map<String, String> headers) {
        if (closed) return reply("text/plain", 503, "Unavailable", headers, new byte[0]);
        String path = uri.getQueryParameter("file");
        if (path == null || !path.startsWith(PREFIX)) return notFound(headers);
        String name = path.substring(PREFIX.length());
        if (!name.toLowerCase(Locale.ROOT).endsWith(".pdf") || name.contains("/") || name.contains("\\")
                || name.indexOf(0) >= 0) return notFound(headers);
        boolean info = "/pdf-local/info.json".equals(uri.getPath());
        boolean image = "/pdf-local/page.webp".equals(uri.getPath());
        if (!info && !image) return notFound(headers);
        try {
            int number = image ? Integer.parseInt(uri.getQueryParameter("page")) : 0;
            int edge = image ? Integer.parseInt(uri.getQueryParameter("edge")) : 0;
            if (image && (number < 1 || edge < 400 || edge > 2200)) return notFound(headers);
            PdfRenderer document = open(path.substring(1));
            if (info) {
                byte[] metadata = ("{\"pageCount\":" + document.getPageCount() + "}").getBytes(StandardCharsets.UTF_8);
                return reply("application/json", 200, "OK", headers, metadata);
            }
            if (number > document.getPageCount()) return notFound(headers);
            try (PdfRenderer.Page page = document.openPage(number - 1)) {
                double scale = (double) edge / Math.max(page.getWidth(), page.getHeight());
                int width = Math.max(1, (int) Math.round(page.getWidth() * scale));
                int height = Math.max(1, (int) Math.round(page.getHeight() * scale));
                Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                try {
                    bitmap.eraseColor(Color.WHITE);
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    ByteArrayOutputStream output = new ByteArrayOutputStream();
                    if (!bitmap.compress(Bitmap.CompressFormat.WEBP, 96, output)) {
                        throw new IOException("Cannot encode page preview");
                    }
                    return reply("image/webp", 200, "OK", headers, output.toByteArray());
                } finally {
                    bitmap.recycle();
                }
            }
        } catch (NumberFormatException invalid) {
            return notFound(headers);
        } catch (IOException | RuntimeException error) {
            Log.w("WanjingLocalPdf", "Could not render packaged PDF", error);
            return reply("text/plain", 500, "PDF unavailable", headers, new byte[0]);
        }
    }

    private PdfRenderer open(String file) throws IOException {
        if (renderer != null && file.equals(currentFile)) return renderer;
        closeCurrent();
        // PdfRenderer expects a seekable PDF starting at byte 0, not a slice of the APK archive.
        File scratch = File.createTempFile("wanjing-reader-", ".pdf", context.getCacheDir());
        try {
            try (InputStream source = context.getAssets().open(file);
                 FileOutputStream output = new FileOutputStream(scratch)) {
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = source.read(buffer)) != -1) output.write(buffer, 0, count);
            }
            ParcelFileDescriptor descriptor = ParcelFileDescriptor.open(scratch, ParcelFileDescriptor.MODE_READ_ONLY);
            try {
                renderer = new PdfRenderer(descriptor); // owns the descriptor after a successful open
            } catch (IOException | RuntimeException error) {
                descriptor.close();
                throw error;
            }
            currentFile = file;
            return renderer;
        } finally {
            // Android keeps the open descriptor readable after unlinking the cache file.
            if (!scratch.delete()) Log.w("WanjingLocalPdf", "Temporary PDF remains in app cache");
        }
    }

    synchronized void close() {
        closed = true;
        closeCurrent();
    }

    private void closeCurrent() {
        if (renderer != null) renderer.close();
        renderer = null;
        currentFile = null;
    }

    private static WebResourceResponse notFound(Map<String, String> headers) {
        return reply("text/plain", 404, "Not Found", headers, new byte[0]);
    }

    private static WebResourceResponse reply(String type, int status, String reason, Map<String, String> headers, byte[] data) {
        return new WebResourceResponse(type, type.startsWith("image/") ? null : "UTF-8", status, reason,
                headers, new ByteArrayInputStream(data));
    }
}
