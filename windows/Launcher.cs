using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

class Launcher {
    const int Port = 41763;
    const string Home = "http://127.0.0.1:41763/";
    static readonly Dictionary<string,string> Routes = new Dictionary<string,string>(StringComparer.Ordinal);
    static void Open() { Process.Start(new ProcessStartInfo(Home) { UseShellExecute = true }); }

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        using (var mutex = new Mutex(false, "Local\\CspHelperOffline41763")) {
            if (!mutex.WaitOne(0)) { Open(); return; }
            var site = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "site");
            foreach (var file in Directory.GetFiles(site, "*", SearchOption.AllDirectories))
                Routes.Add("/" + file.Substring(site.Length+1).Replace('\\','/'), file);
            Routes["/"] = Routes["/index.html"];
            var listener = new TcpListener(IPAddress.Loopback, Port);
            try { listener.Start(); }
            catch (SocketException) { MessageBox.Show("本地端口 41763 已被占用，请关闭占用程序后重试。"); return; }
            var thread = new Thread(() => {
                try { while (true) { var client = listener.AcceptTcpClient(); ThreadPool.QueueUserWorkItem(_ => Serve(client)); } }
                catch (SocketException) { }
            });
            thread.IsBackground = true; thread.Start();
            ThreadPool.QueueUserWorkItem(_ => CppJudge.Warmup());
            try {
                Application.Run(new DesktopWindow(Home, Array.IndexOf(args, "--test") >= 0));
            } finally {
                listener.Stop();
                CppJudge.Shutdown();
            }
        }
    }

    static void Serve(TcpClient client) {
        using (client) {
            NetworkStream stream = null;
            bool wrote = false;
            try {
                client.ReceiveTimeout=8000; client.SendTimeout=45000;
                stream=client.GetStream();
                var header=new List<byte>();
                bool headerComplete=false;
                while (header.Count < 16384) {
                    int b=stream.ReadByte(); if (b<0) return; header.Add((byte)b);
                    int n=header.Count;
                    if(n>=4 && header[n-4]==13 && header[n-3]==10 && header[n-2]==13 && b==10) { headerComplete=true; break; }
                }
                if(!headerComplete) {
                    wrote=true; Write(stream,"HTTP/1.1 431 Request Header Fields Too Large\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                }
                string[] lines=Encoding.ASCII.GetString(header.ToArray()).Split(new[]{"\r\n"},StringSplitOptions.None);
                string[] req=lines[0].Split(' ');
                if(req.Length!=3) { wrote=true; Write(stream,"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return; }
                var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                for(int i=1;i<lines.Length;i++) {
                    int colon=lines[i].IndexOf(':');
                    if(colon>0) headers[lines[i].Substring(0,colon).Trim()]=lines[i].Substring(colon+1).Trim();
                }
                string host;
                if(!headers.TryGetValue("Host",out host) || !host.Equals("127.0.0.1:41763",StringComparison.OrdinalIgnoreCase)) {
                    wrote=true; Write(stream,"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                }
                string method=req[0];
                string reqPath=req[1].Split('?')[0];

                if(method=="GET" && reqPath=="/api/judge/status") {
                    wrote=true; WriteJson(stream,"200 OK",CppJudge.StatusJson(req[1]=="/api/judge/status?refresh=1"));
                    return;
                }
                if(method=="POST" && reqPath=="/api/judge/run") {
                    string judgeHdr, originHdr, fetchSiteHdr;
                    bool okHdr = headers.TryGetValue("X-CSP-Judge",out judgeHdr) && judgeHdr=="1";
                    bool okOrigin = !headers.TryGetValue("Origin",out originHdr) || originHdr.Equals("http://127.0.0.1:41763",StringComparison.OrdinalIgnoreCase);
                    bool okFetchSite = !headers.TryGetValue("Sec-Fetch-Site",out fetchSiteHdr) ||
                        fetchSiteHdr.Equals("same-origin",StringComparison.OrdinalIgnoreCase) ||
                        fetchSiteHdr.Equals("none",StringComparison.OrdinalIgnoreCase);
                    if(!okHdr || !okOrigin || !okFetchSite) {
                        wrote=true; Write(stream,"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                    }
                    if(headers.ContainsKey("Transfer-Encoding")) {
                        wrote=true; Write(stream,"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                    }
                    string lenHdr; int contentLen=0;
                    if(!headers.TryGetValue("Content-Length",out lenHdr) || !int.TryParse(lenHdr,out contentLen) || contentLen<0) {
                        wrote=true; Write(stream,"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                    }
                    if(contentLen>262144) {
                        wrote=true; Write(stream,"HTTP/1.1 413 Payload Too Large\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                    }
                    byte[] bodyBytes=new byte[contentLen];
                    int readTotal=0;
                    while(readTotal<contentLen) {
                        int n=stream.Read(bodyBytes,readTotal,contentLen-readTotal);
                        if(n<=0) return;
                        readTotal+=n;
                    }
                    string bodyText=Encoding.UTF8.GetString(bodyBytes);
                    bool badRequest;
                    string result=CppJudge.RunJson(bodyText,out badRequest);
                    wrote=true; WriteJson(stream,badRequest ? "400 Bad Request" : "200 OK",result);
                    return;
                }

                string file;
                if(method!="GET" || !Routes.TryGetValue(reqPath,out file)){
                    wrote=true; Write(stream,"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return;
                }
                string type="application/octet-stream";
                switch(Path.GetExtension(file)){
                    case ".html":type="text/html; charset=utf-8";break;
                    case ".js":type="text/javascript";break;
                    case ".wasm":type="application/wasm";break;
                    case ".png":type="image/png";break;
                    case ".json":type="application/json";break;
                    case ".webmanifest":type="application/manifest+json";break;
                }
                using(var data=File.OpenRead(file)){
                    wrote=true;
                    Write(stream,"HTTP/1.1 200 OK\r\nContent-Type: "+type+"\r\nCache-Control: no-store\r\nContent-Length: "+data.Length+"\r\nConnection: close\r\n\r\n");
                    data.CopyTo(stream);
                }
            } catch(IOException) { } catch(SocketException) { } catch(Exception) { }
            finally {
                if (wrote && stream != null) GracefulClose(client, stream);
            }
        }
    }
    static void GracefulClose(TcpClient client, NetworkStream stream) {
        try { stream.Flush(); } catch (Exception) { }
        try { client.Client.Shutdown(SocketShutdown.Send); } catch (Exception) { }
        try {
            client.ReceiveTimeout = 150;
            byte[] drain = new byte[1024];
            int total = 0;
            while (total < 65536) {
                int n = stream.Read(drain, 0, drain.Length);
                if (n <= 0) break;
                total += n;
            }
        } catch (Exception) { }
    }
    static void Write(Stream stream,string text){byte[] bytes=Encoding.ASCII.GetBytes(text);stream.Write(bytes,0,bytes.Length);}
    static void WriteJson(Stream stream,string status,string json){
        byte[] body=Encoding.UTF8.GetBytes(json);
        Write(stream,"HTTP/1.1 "+status+"\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: "+body.Length+"\r\nConnection: close\r\n\r\n");
        stream.Write(body,0,body.Length);
    }
}
