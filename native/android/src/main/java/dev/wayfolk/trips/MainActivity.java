package dev.wayfolk.trips;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.view.WindowManager;
import android.widget.*;
import static android.Manifest.permission.*;
import java.util.Locale;

public final class MainActivity extends Activity {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private TextView status,expiry;
    private EditText code;
    private Button start;
    private final Runnable refresh=new Runnable(){
        public void run(){
            status.setText(TripService.message);
            long until=TripService.validUntil;
            long seconds=(until-System.currentTimeMillis())/1000;
            expiry.setText(until==0?"":seconds>0?"Last update expires in "+seconds+"s":"Waiting for a fresh update");
            start.setEnabled(!TripService.running);
            handler.postDelayed(this,1000);
        }
    };

    @Override public void onCreate(Bundle state){
        if((getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES) setTheme(android.R.style.Theme_Material_NoActionBar);
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout panel=new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        int pad=(int)(24*getResources().getDisplayMetrics().density);
        panel.setPadding(pad,3*pad,pad,2*pad);
        TextView title=new TextView(this);
        title.setText("Wayfolk Trips");
        title.setTextSize(28);
        panel.addView(title);
        if(!BuildConfig.ORIGIN.endsWith(".invalid")) {
            for(String path:new String[]{"","/#my-rides"}){
            Button board=new Button(this);
            board.setText(path.isEmpty()?"Open Wayfolk in browser":"My rides");
            board.setOnClickListener(v->{
                Intent open=new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(BuildConfig.ORIGIN+path));
                try { startActivity(open); }
                catch(ActivityNotFoundException e) { Toast.makeText(this,"Browser unavailable",Toast.LENGTH_SHORT).show(); }
            });
            panel.addView(board);
            }
        }
        TextView info=new TextView(this);
        info.setText("Pair while parked. A 16-character trip code shares rounded GPS with your passenger. A 17-character nearby code sends only your rounded area for request alerts for up to 30 minutes. Both work while locked. Stop below or from the notification.");
        info.setTextSize(17);
        info.setPadding(0,pad,0,pad);
        panel.addView(info);
        code=new EditText(this);
        code.setHint("Trip or nearby code");
        code.setSingleLine();
        code.setSaveEnabled(false);
        code.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        code.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO);
        code.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(19)});
        panel.addView(code);
        start=new Button(this);
        start.setText("Start paired session");
        start.setOnClickListener(v->startTrip());
        panel.addView(start);
        Button stop=new Button(this);
        stop.setText("Stop session");
        stop.setOnClickListener(v->{if(stopService(new Intent(this,TripService.class)))v.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);});
        panel.addView(stop);
        status=new TextView(this);
        status.setAccessibilityLiveRegion(1);
        panel.addView(status);
        expiry=new TextView(this);
        expiry.setTextSize(16);
        panel.addView(expiry);
        ScrollView scroll=new ScrollView(this);
        scroll.addView(panel);
        setContentView(scroll);
    }
    @Override public void onResume(){super.onResume();handler.post(refresh);}
    @Override public void onPause(){handler.removeCallbacks(refresh);super.onPause();}
    private void startTrip(){
        String value=code.getText().toString().replace(" ","").toUpperCase(Locale.ROOT);
        if(!value.matches("N?[A-HJ-NP-Z2-9]{16}")){code.setError("Enter the code from Pair phone.");return;}
        if(BuildConfig.ORIGIN.endsWith(".invalid")){TripService.message="This build has no paired server.";return;}
        if(checkSelfPermission(ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED ||
            (Build.VERSION.SDK_INT>=33 && checkSelfPermission(POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)){
            requestPermissions(Build.VERSION.SDK_INT>=33?
                new String[]{ACCESS_COARSE_LOCATION,ACCESS_FINE_LOCATION,POST_NOTIFICATIONS}:
                new String[]{ACCESS_COARSE_LOCATION,ACCESS_FINE_LOCATION},1);
            TripService.message="Allow precise location and notifications, then tap Start again.";
            return;
        }
        code.setText("");
        try { startForegroundService(new Intent(this,TripService.class).putExtra("code",value)); }
        catch(RuntimeException e){ TripService.message="Unable to start. Check permissions."; }
    }
}
