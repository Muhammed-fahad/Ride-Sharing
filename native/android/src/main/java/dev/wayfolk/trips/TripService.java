package dev.wayfolk.trips;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

public final class TripService extends Service implements LocationListener {
    static volatile boolean running;
    static volatile long validUntil;
    static volatile String message="Sharing off";
    private final ExecutorService network=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Runnable expired=()->end("Sharing stopped. No recent location.");
    private LocationManager gps;
    private volatile boolean closed;
    private String token;
    private boolean sending,nearby;
    private long last,started;
    @Override public IBinder onBind(Intent i){return null;}

    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent==null||"stop".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        if(running)return START_NOT_STICKY;
        final String code=intent.getStringExtra("code");
        nearby=code!=null&&code.length()==17&&code.startsWith("N");
        try{
            NotificationManager manager=getSystemService(NotificationManager.class);
            manager.createNotificationChannel(new NotificationChannel("trip","Trip sharing",NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop=PendingIntent.getService(this,0,new Intent(this,TripService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
            Notification note=new Notification.Builder(this,"trip")
                .setContentTitle(nearby?"Nearby alerts active":"Wayfolk trip location active").setContentText(nearby?"Checking rounded area while locked":"Sharing rounded GPS for one booking")
                .setOngoing(true).setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .addAction(new Notification.Action.Builder(null,"Stop",stop).build()).build();
            startForeground(1,note);
            running=true;
            message="Connecting…";
            gps=getSystemService(LocationManager.class);
            if(!manager.areNotificationsEnabled()||!gps.isProviderEnabled(LocationManager.GPS_PROVIDER))
                throw new IllegalStateException();
            resetTimeout();
            network.execute(()->{
                try{
                    token=post(new JSONObject().put("op",nearby?"nearbyClaim":"claim").put("code",code)).getString("token");
                    main.post(()->{
                        if(closed)return;
                        try{
                            message="Waiting for GPS…";
                            started=SystemClock.elapsedRealtimeNanos();
                            gps.requestLocationUpdates(LocationManager.GPS_PROVIDER,12000L,0f,this,Looper.getMainLooper());
                        }catch(RuntimeException e){end("Location unavailable.");}
                    });
                }catch(Exception e){main.post(()->end("Could not pair. Check access and request a fresh code."));}
            });
        }catch(RuntimeException e){end("Check notification permission and GPS.");}
        return START_NOT_STICKY;
    }

    private void resetTimeout(){
        main.removeCallbacks(expired);
        main.postDelayed(expired,40000);
    }
    private void end(String reason){
        if(!closed){message=reason;stopSelf();}
    }
    private boolean canShare(){
        if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                != android.content.pm.PackageManager.PERMISSION_GRANTED)return false;
        NotificationManager manager=getSystemService(NotificationManager.class);
        NotificationChannel channel=manager.getNotificationChannel("trip");
        return manager.areNotificationsEnabled() && channel!=null
            && channel.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    @Override public void onLocationChanged(Location location){
        long now=System.currentTimeMillis(),age=now-location.getTime();
        if(closed)return;
        if(!canShare()){end("Sharing stopped. Check location and notification access.");return;}
        long elapsed=SystemClock.elapsedRealtimeNanos()-location.getElapsedRealtimeNanos();
        if(sending||location.getElapsedRealtimeNanos()<started||elapsed<0||elapsed>12000000000L||
            now-last<10000||age<0||age>12000||!location.hasAccuracy()||
            !Float.isFinite(location.getAccuracy())||location.getAccuracy()<0||location.getAccuracy()>250||
            !Double.isFinite(location.getLatitude())||Math.abs(location.getLatitude())>90||
            !Double.isFinite(location.getLongitude())||Math.abs(location.getLongitude())>180)return;
        last=now;
        sending=true;
        double scale=nearby?100.0:1000.0;
        double lat=Math.round(location.getLatitude()*scale)/scale;
        double lng=Math.round(location.getLongitude()*scale)/scale;
        long sampled=location.getTime();
        float accuracy=location.getAccuracy();
        network.execute(()->{
            if(closed)return;
            try{
                if(!canShare()||System.currentTimeMillis()-sampled>12000)throw new IOException();
                JSONObject reply=post(new JSONObject().put("op",nearby?"nearbyFix":"fix").put("token",token).put("sampled",sampled)
                    .put("point",new org.json.JSONArray().put(lat).put(lng)).put("accuracy",accuracy));
                long expiry=reply.getLong("expires");
                if(expiry<=System.currentTimeMillis()||expiry>sampled+45000)throw new IOException();
                main.post(()->{if(!closed){
                    validUntil=expiry;
                    sending=false;
                    message=nearby?"Checking nearby requests":"Location update accepted";
                    if(nearby&&reply.optBoolean("alert")){
                        NotificationManager manager=getSystemService(NotificationManager.class);
                        if(!manager.areNotificationsEnabled()){end("Notifications disabled.");return;}
                        manager.notify(2,new Notification.Builder(this,"trip")
                            .setContentTitle("Wayfolk update").setContentText("Check Drive when parked.")
                            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                            .setTimeoutAfter(Math.max(1,expiry-System.currentTimeMillis())).build());
                    }
                    resetTimeout();
                }});
            }catch(Exception e){main.post(()->end("Sharing stopped. Check the trip and reconnect."));}
        });
    }
    @Override public void onProviderDisabled(String provider){end("GPS turned off.");}
    @Override public void onProviderEnabled(String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
    @Override public void onDestroy(){
        validUntil=0;
        closed=true;
        main.removeCallbacksAndMessages(null);
        try{if(gps!=null)gps.removeUpdates(this);}catch(SecurityException ignored){}
        network.execute(()->{try{if(token!=null)post(new JSONObject().put("op",nearby?"nearbyStop":"stop").put("token",token));}catch(Exception ignored){}});
        network.shutdown();
        if(running&&!message.startsWith("Sharing stopped")&&!message.startsWith("Could not"))message="Sharing off";
        running=false;
        getSystemService(NotificationManager.class).cancel(2);
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    private JSONObject post(JSONObject body)throws Exception{
        HttpsURLConnection connection=(HttpsURLConnection)new URL(BuildConfig.ORIGIN+"/api/tracker").openConnection();
        try{
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(6000);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type","application/json");
            connection.setRequestProperty("X-Wayfolk-Device","1");
            connection.setDoOutput(true);
            try(OutputStream out=connection.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
            if(connection.getResponseCode()!=200)throw new IOException();
            try(BufferedReader in=new BufferedReader(new InputStreamReader(connection.getInputStream(),StandardCharsets.UTF_8))){
                return new JSONObject(in.readLine());
            }
        }finally{connection.disconnect();}
    }
}
