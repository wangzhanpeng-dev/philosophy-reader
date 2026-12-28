package dev.wangzhanpeng.philosophyatlas;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Local reader. Only opt-in API requests may leave the document via HTTPS. */
public final class ReaderActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String ENTRY = ORIGIN + "/index.html";
    private static final int OPEN = 41, SAVE = 42;
    private static final int PAPER = Color.rgb(248,247,242);
    private WebView reader;
    private WebMessagePort exportPort;
    private ValueCallback<Uri[]> openCallback;
    private String pendingText;
    private BackHandler backHandler;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(PAPER);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 30) fitSystemBars(frame);
        if (WebView.getCurrentWebViewPackage() == null) {
            TextView notice = new TextView(this);
            notice.setText("请先启用或更新 Android 系统 WebView，再打开哲思图谱。");
            notice.setTextSize(18);
            notice.setGravity(Gravity.CENTER);
            notice.setPadding(54,54,54,54);
            frame.addView(notice);
            return;
        }
        reader = new WebView(this);
        frame.addView(reader, new FrameLayout.LayoutParams(-1,-1));
        if (Build.VERSION.SDK_INT >= 33) backHandler = new BackHandler(this);
        configureReader();
        reader.loadUrl(ENTRY);
    }

    private void fitSystemBars(View root) {
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
        root.requestApplyInsets();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureReader() {
        reader.setBackgroundColor(PAPER);
        WebSettings s = reader.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setSupportMultipleWindows(false);
        reader.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return resource(request);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) return true;
                if (isReader(uri)) return false;
                if (request.hasGesture() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                        && uri.getHost()!=null) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException | SecurityException ignored) {
                        tell("请先安装可以打开此链接的浏览器。");
                    }
                }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (isReader(Uri.parse(url))) {
                    connectExportChannel(view);
                    updateBack(view);
                }
            }
            @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                updateBack(view);
            }
        });
        reader.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (openCallback != null) openCallback.onReceiveValue(null);
                openCallback = result;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                // Document providers disagree about the MIME of JSON, .bin and .onnx_data.
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(intent,OPEN); }
                catch (ActivityNotFoundException | SecurityException e) {
                    openCallback=null;
                    result.onReceiveValue(null);
                    tell("无法打开系统文件选择器。");
                }
                return true;
            }
        });
    }

    private static boolean isReader(Uri uri) {
        return ENTRY.equals(uri.buildUpon().fragment(null).build().toString());
    }

    private WebResourceResponse resource(WebResourceRequest req) {
        Uri url = req.getUrl();
        // API requests originate exclusively in the bundled document. Keep assets local.
        if (!req.isForMainFrame() && "https".equals(url.getScheme()) && url.getHost()!=null
                && !"appassets.androidplatform.net".equalsIgnoreCase(url.getHost())
                && ("POST".equals(req.getMethod()) || "OPTIONS".equals(req.getMethod()))) {
            return null;
        }
        String path = url.getEncodedPath();
        if ("GET".equals(req.getMethod()) && "https".equals(url.getScheme())
                && "appassets.androidplatform.net".equals(url.getEncodedAuthority()) && path!=null) {
            boolean html = "/index.html".equals(path);
            if (html || "/corpus/index.bin".equals(path) || "/corpus/excerpts.bin".equals(path)
                    || "/corpus/encoder.bin".equals(path)) {
                try {
                    return new WebResourceResponse(html?"text/html":"application/octet-stream",
                            html?"UTF-8":null,200,"OK",Collections.singletonMap("Cache-Control","no-store"),
                            getAssets().open(path.substring(1),AssetManager.ACCESS_STREAMING));
                } catch (IOException ignored) { /* fail closed */ }
            }
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
    }

    // The port is transferred only to the main, bundled document. Web content
    // can suggest a filename and text, never a path or a destination URI.
    private void connectExportChannel(WebView view) {
        if (exportPort!=null) exportPort.close();
        WebMessagePort[] ports=view.createWebMessageChannel();
        exportPort=ports[0];
        exportPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                String data=message.getData();
                if (data!=null && !isFinishing() && !isDestroyed()) requestExport(data);
            }
        },new Handler(Looper.getMainLooper()));
        view.postWebMessage(new WebMessage("atlas-export",new WebMessagePort[]{ports[1]}),Uri.parse(ORIGIN));
    }

    private void requestExport(String data) {
        if (pendingText!=null) { tell("请先完成上一次保存。"); return; }
        try {
            JSONObject message=new JSONObject(data);
            String name=message.getString("name");
            if (!name.matches("[\\p{L}\\p{N}_-]{1,100}\\.(json|txt|argdown)")) {
                tell("暂不支持这个文件名。");
                return;
            }
            pendingText=message.getString("text");
            Intent writer=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(name.endsWith(".json")?"application/json":name.endsWith(".argdown")?"application/octet-stream":"text/plain")
                    .putExtra(Intent.EXTRA_TITLE,name);
            startActivityForResult(writer,SAVE);
        } catch (JSONException | ActivityNotFoundException | SecurityException e) {
            pendingText=null;
            tell("无法打开系统保存窗口。");
        }
    }

    @Override protected void onActivityResult(int code,int status,Intent result) {
        super.onActivityResult(code,status,result);
        if (code==OPEN && openCallback!=null) {
            ValueCallback<Uri[]> callback=openCallback;
            openCallback=null;
            Uri uri=status==RESULT_OK && result!=null?result.getData():null;
            callback.onReceiveValue(uri!=null && "content".equals(uri.getScheme())?new Uri[]{uri}:null);
        } else if (code==SAVE) {
            String text=pendingText;
            pendingText=null;
            Uri dest=status==RESULT_OK && result!=null?result.getData():null;
            if (dest==null || !"content".equals(dest.getScheme())) return;
            if (text==null) { tell("本次导出已中断，请重新导出。"); return; }
            new Thread(()->writeDocument(dest,text),"atlas-export").start();
        }
    }

    private void writeDocument(Uri uri,String text) {
        try {
            try (OutputStream out=getContentResolver().openOutputStream(uri,"wt")) {
                if (out==null) throw new IOException("No output stream");
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
            runOnUiThread(()->tell("文件已保存。"));
        } catch (IOException | RuntimeException e) {
            runOnUiThread(()->tell("保存失败，请检查可用空间或换个位置重试。"));
        }
    }

    private void tell(String text) {
        Toast.makeText(getApplicationContext(),text,Toast.LENGTH_SHORT).show();
    }
    private void updateBack(WebView view) {
        if (Build.VERSION.SDK_INT>=33 && backHandler!=null) backHandler.listen(view.canGoBack());
    }
    @Override public void onBackPressed() {
        if (reader!=null && reader.canGoBack()) reader.goBack();
        else super.onBackPressed();
    }
    private static final class BackHandler {
        private final OnBackInvokedCallback callback;
        private final OnBackInvokedDispatcher dispatcher;
        private boolean listening;
        BackHandler(ReaderActivity activity) {
            callback=activity::onBackPressed;
            dispatcher=activity.getOnBackInvokedDispatcher();
        }
        void listen(boolean enabled) {
            if(enabled==listening)return;
            if(enabled)dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT,callback);
            else dispatcher.unregisterOnBackInvokedCallback(callback);
            listening=enabled;
        }
    }
    @Override protected void onDestroy() {
        if (Build.VERSION.SDK_INT>=33 && backHandler!=null) backHandler.listen(false);
        if (openCallback!=null) openCallback.onReceiveValue(null);
        if (exportPort!=null) exportPort.close();
        if (reader!=null) {
            ((FrameLayout)reader.getParent()).removeView(reader);
            reader.destroy();
        }
        super.onDestroy();
    }
}
