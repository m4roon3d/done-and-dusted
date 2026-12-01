package app.doneanddusted;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

/** Reads the words on a photo (a bill), on the phone itself: nothing is uploaded. Uses Google's ML Kit via Play services. */
@CapacitorPlugin(name = "DDText")
public class TextPlugin extends Plugin {
    @PluginMethod
    public void read(PluginCall call) {
        String b64 = call.getString("image");
        if (b64 == null || b64.isEmpty()) { call.reject("No picture"); return; }
        int comma = b64.indexOf(',');
        if (b64.startsWith("data:") && comma > 0) b64 = b64.substring(comma + 1);
        Bitmap bmp;
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception e) { call.reject("Couldn't open that picture"); return; }
        if (bmp == null) { call.reject("Couldn't open that picture"); return; }
        final TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        reader.process(InputImage.fromBitmap(bmp, 0)) // the app has already turned the photo the right way up
            .addOnSuccessListener(result -> {
                JSObject out = new JSObject();
                out.put("text", result.getText());
                call.resolve(out);
                reader.close();
            })
            .addOnFailureListener(e -> {
                // the first time, Play services may still be fetching the reading model
                call.reject("Couldn't read it yet. If this is the first time, give it a minute and try again.");
                reader.close();
            });
    }
}
