package io.github.z48212057.wanjinglookup;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String HOST = "lookup.invalid";
    private static final String ORIGIN = "https://" + HOST;
    private static final int BACKGROUND = Color.rgb(16, 28, 42);
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)");
    private static final String CSP = "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";
    private FrameLayout frame;
    private WebView desk;
    private WebView reader;
    private LocalPdfPages pdfPages;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().setNavigationBarColor(BACKGROUND);
        frame = new FrameLayout(this);
        pdfPages = new LocalPdfPages(getApplicationContext());
        frame.setBackgroundColor(BACKGROUND);
        setContentView(frame);
        desk = makeView(false);
        if (saved == null || desk.restoreState(saved) == null) desk.loadUrl(ORIGIN + "/storybook.html");
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        desk.saveState(out);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView makeView(boolean isReader) {
        WebView view = new WebView(this);
        view.setBackgroundColor(BACKGROUND);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setGeolocationEnabled(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView ignored, WebResourceRequest request) {
                return localAsset(request);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView opened, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame() || !isLocal(url)) return true;
                String pathname = url.getPath();
                if (isReader && "/close-reader".equals(pathname)) {
                    closeReader();
                    return true;
                }
                if (!isReader && "/pdf.html".equals(pathname)) {
                    if (reader == null) {
                        reader = makeView(true);
                        reader.loadUrl(url.toString());
                    }
                    return true;
                }
                return isReader || !("/".equals(pathname) || "/storybook.html".equals(pathname));
            }
        });
        frame.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return view;
    }

    private void closeReader() {
        if (reader == null) return;
        frame.removeView(reader);
        reader.destroy();
        reader = null;
    }

    @Override public void onBackPressed() {
        if (reader != null) {
            closeReader();
        } else {
            desk.evaluateJavascript("(()=>{const b=document.querySelector('.lookup-zoom button:last-child')"
                    + "||document.querySelector('[data-lookup-intro-back]');"
                    + "if(!b)return false;b.click();return true;})()", closed -> {
                if (!"true".equals(closed)) {
                    if (desk.canGoBack()) desk.goBack();
                    else finish();
                }
            });
        }
    }

    @Override protected void onDestroy() {
        closeReader();
        if (desk != null) {
            frame.removeView(desk);
            desk.destroy();
        }
        new Thread(pdfPages::close, "wanjing-pdf-close").start();
        super.onDestroy();
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getAuthority());
    }

    private static String mime(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".pdf")) return "application/pdf";
        return null;
    }

    private static WebResourceResponse empty(int status, String reason, Map<String, String> headers) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason, headers, new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse localAsset(WebResourceRequest request) {
        Uri url = request.getUrl();
        if (!isLocal(url)) return empty(403, "Forbidden", null);
        boolean head = "HEAD".equals(request.getMethod());
        if (!head && !"GET".equals(request.getMethod())) return empty(405, "Method Not Allowed", null);
        String rawPath = url.getPath();
        if (rawPath == null || !rawPath.startsWith("/")) return empty(404, "Not Found", null);
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Security-Policy", CSP);
        headers.put("X-Content-Type-Options", "nosniff");
        if (rawPath.startsWith("/pdf-local/")) {
            headers.put("Cache-Control", "no-store");
            return head ? empty(405, "Method Not Allowed", headers) : pdfPages.serve(url, headers);
        }
        String file = "/".equals(rawPath) ? "storybook.html" : rawPath.substring(1);
        for (String part : file.split("/", -1)) {
            if (part.isEmpty() || part.equals(".") || part.equals("..") || part.contains("\\") || part.indexOf(0) >= 0)
                return empty(400, "Bad Request", null);
        }
        if (!(file.equals("storybook.html") || file.equals("pdf.html") || file.startsWith("assets/")
                || file.startsWith("media/wanjing/"))) return empty(404, "Not Found", null);
        String type = mime(file);
        if (type == null) return empty(404, "Not Found", null);
        try {
            if (!type.equals("application/pdf")) {
                InputStream body = null;
                if ((file.startsWith("assets/wanjing/cards/") || file.startsWith("media/wanjing/"))
                        && (type.equals("image/png") || type.equals("image/jpeg"))) {
                    try {
                        body = getAssets().open(file + ".webp");
                        type = "image/webp";
                    } catch (IOException noVariant) {
                        // Small or non-beneficial images keep their original encoding.
                    }
                }
                if (body == null) body = getAssets().open(file);
                if (head) {
                    body.close();
                    body = new ByteArrayInputStream(new byte[0]);
                }
                String encoding = type.startsWith("text/") || type.equals("application/json") || type.equals("image/svg+xml")
                        ? "UTF-8" : null;
                return new WebResourceResponse(type, encoding, 200, "OK", headers, body);
            }
            return pdf(file, request, head, headers);
        } catch (IOException | NumberFormatException absent) {
            return empty(404, "Not Found", null);
        }
    }

    private WebResourceResponse pdf(String file, WebResourceRequest request, boolean head, Map<String, String> headers)
            throws IOException {
        try (AssetFileDescriptor descriptor = getAssets().openFd(file)) {
            long length = descriptor.getLength();
            long start = 0;
            long end = length - 1;
            String requested = null;
            for (Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
                if (header.getKey().equalsIgnoreCase("Range")) requested = header.getValue();
            }
            headers.put("Accept-Ranges", "bytes");
            if (requested != null) {
                Matcher matcher = RANGE.matcher(requested);
                boolean valid = matcher.matches() && !(matcher.group(1).isEmpty() && matcher.group(2).isEmpty());
                if (valid) {
                    if (matcher.group(1).isEmpty()) start = Math.max(0, length - Long.parseLong(matcher.group(2)));
                    else {
                        start = Long.parseLong(matcher.group(1));
                        if (!matcher.group(2).isEmpty()) end = Math.min(end, Long.parseLong(matcher.group(2)));
                    }
                }
                if (!valid || start > end) {
                    headers.put("Content-Range", "bytes */" + length);
                    return empty(416, "Range Not Satisfiable", headers);
                }
                headers.put("Content-Range", "bytes " + start + "-" + end + "/" + length);
            }
            long count = end - start + 1;
            headers.put("Content-Length", Long.toString(count));
            InputStream body = new ByteArrayInputStream(new byte[0]);
            if (!head) {
                AssetFileDescriptor opened = getAssets().openFd(file);
                InputStream stream = opened.createInputStream();
                long skipped = 0;
                try {
                    while (skipped < start) {
                        long step = stream.skip(start - skipped);
                        if (step <= 0) throw new IOException("PDF range unavailable");
                        skipped += step;
                    }
                } catch (IOException error) {
                    stream.close();
                    throw error;
                }
                body = new BoundedStream(stream, count);
            }
            return new WebResourceResponse("application/pdf", null, requested == null ? 200 : 206,
                    requested == null ? "OK" : "Partial Content", headers, body);
        }
    }

    private static final class BoundedStream extends InputStream {
        private final InputStream stream;
        private long remaining;
        BoundedStream(InputStream stream, long length) {
            this.stream = stream;
            this.remaining = length;
        }
        @Override public int read() throws IOException {
            if (remaining == 0) return -1;
            int value = stream.read();
            if (value >= 0) remaining--;
            return value;
        }
        @Override public int read(byte[] target, int offset, int length) throws IOException {
            if (length == 0) return 0;
            if (remaining == 0) return -1;
            int count = stream.read(target, offset, (int) Math.min(remaining, length));
            if (count > 0) remaining -= count;
            return count;
        }
        @Override public int available() throws IOException { return (int) Math.min(remaining, stream.available()); }
        @Override public void close() throws IOException { stream.close(); }
    }
}
