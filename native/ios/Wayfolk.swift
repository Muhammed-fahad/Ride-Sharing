import SwiftUI
import CoreLocation

@main
struct WayfolkTrips: App {
    @StateObject private var trip = Trip()
    @State private var code = ""
    @Environment(\.scenePhase) private var scene

    var body: some Scene {
        WindowGroup {
            NavigationStack {
                Form {
                    if let board = trip.boardURL {
                        Link("Open Wayfolk in browser", destination: board)
                        if let rides = URL(string: "/#my-rides", relativeTo: board)?.absoluteURL {
                            Link("My rides", destination: rides)
                        }
                    }
                    Section("Confirmed driver trip") {
                        Text("Pair while parked. Share rounded location with the passenger even when locked. Your trip’s ETA permission applies.")
                        SecureField("16-character phone code", text: $code)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .disabled(trip.active)
                        Button("Start trip sharing") {
                            if trip.start(code) { code = "" }
                        }.disabled(trip.active)
                    }
                    Section {
                        Text(trip.message)
                        if let until = trip.validUntil {
                            TimelineView(.periodic(from: .now, by: 1)) { tick in
                                let seconds = max(0, Int(until.timeIntervalSince(tick.date)))
                                Label(seconds > 0 ? "Last update expires in \(seconds)s" : "Waiting for a fresh update", systemImage: "clock")
                                    .font(.subheadline.monospacedDigit())
                            }
                        }
                        Button("Stop sharing", role: .destructive) { trip.stop(); UISelectionFeedbackGenerator().selectionChanged() }
                            .disabled(!trip.active)
                    } footer: {
                        Text("You can also disconnect this phone from the confirmed booking. A previous fix can remain visible for up to 45 seconds.")
                    }
                }.navigationTitle("Wayfolk Trips")
            }.onChange(of: scene) { phase in
                if phase == .background { code = "" }
            }
        }
    }
}

final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

@MainActor
final class Trip: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var message = "Sharing off"
    @Published private(set) var validUntil: Date?
    @Published private(set) var active = false
    private let manager = CLLocationManager()
    private let session = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    private var token: String?
    private var generation = UUID()
    private var timeout: Task<Void, Never>?
    private var sending = false
    private var last = Date.distantPast
    private var started = Date.distantFuture
    var boardURL: URL? {
        endpoint?.deletingLastPathComponent().deletingLastPathComponent()
    }
    private var endpoint: URL? {
        guard let host = Bundle.main.object(forInfoDictionaryKey: "WayfolkHost") as? String,
              !host.hasSuffix(".invalid"),
              host.range(of: "^[A-Za-z0-9.-]+$", options: .regularExpression) != nil else { return nil }
        return URL(string: "https://" + host + "/api/tracker")
    }

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager.distanceFilter = kCLDistanceFilterNone
        manager.activityType = .automotiveNavigation
        manager.showsBackgroundLocationIndicator = true
        manager.pausesLocationUpdatesAutomatically = false
    }

    private func post(_ body: [String:Any]) async throws -> [String:Any] {
        guard let url = endpoint else { throw URLError(.badURL) }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.httpMethod = "POST"
        request.httpShouldHandleCookies = false
        request.setValue("application/json", forHTTPHeaderField:"Content-Type")
        request.setValue("1", forHTTPHeaderField:"X-Wayfolk-Device")
        request.httpBody = try JSONSerialization.data(withJSONObject:body)
        let (data,response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let answer = try JSONSerialization.jsonObject(with: data) as? [String:Any]
        else { throw URLError(.badServerResponse) }
        return answer
    }

    func start(_ raw: String) -> Bool {
        guard !active, UIApplication.shared.applicationState == .active else { return false }
        guard endpoint != nil else { message = "This build has no paired server."; return false }
        let code = raw.uppercased().replacingOccurrences(of:" ",with:"")
        guard code.range(of:"^[A-HJ-NP-Z2-9]{16}$",options:.regularExpression) != nil
        else { message = "Enter the code from Pair phone."; return false }
        if manager.authorizationStatus == .notDetermined {
            manager.requestWhenInUseAuthorization()
            message = "Allow precise location, then tap Start again."
            return false
        }
        guard authorized else { message = "Allow precise location in Settings."; return false }
        active = true
        message = "Connecting to booking…"
        let attempt = generation
        armTimeout()
        Task {
            do {
                let response = try await post(["op":"claim","code":code])
                guard let key = response["token"] as? String else { throw URLError(.badServerResponse) }
                guard generation == attempt else { revoke(key); return }
                token = key
                guard UIApplication.shared.applicationState == .active, authorized else { stop(); return }
                manager.allowsBackgroundLocationUpdates = true
                started = Date()
                manager.startUpdatingLocation()
                message = "Waiting for GPS…"
            } catch {
                if generation == attempt { stop("Could not pair. Check the trip and get a new code.") }
            }
        }
        return true
    }

    private var authorized: Bool {
        [.authorizedWhenInUse,.authorizedAlways].contains(manager.authorizationStatus)
            && manager.accuracyAuthorization == .fullAccuracy
    }

    private func armTimeout() {
        timeout?.cancel()
        timeout = Task {
            do { try await Task.sleep(nanoseconds:40_000_000_000) } catch { return }
            if !Task.isCancelled { stop("Sharing stopped. No recent location.") }
        }
    }
    private func revoke(_ key: String) {
        Task { _ = try? await post(["op":"stop","token":key]) }
    }
    func stop(_ reason: String = "Sharing off") {
        generation = UUID()
        timeout?.cancel()
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        if let key = token { revoke(key) }
        token = nil
        validUntil = nil
        active = false
        sending = false
        last = .distantPast
        message = reason
    }
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor [weak self] in
            guard let self, self.active, !self.authorized else { return }
            self.stop("Location access changed.")
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if (error as? CLError)?.code == .locationUnknown { return }
        Task { @MainActor [weak self] in
            guard let self, self.active else { return }
            self.stop("GPS unavailable.")
        }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let fix = locations.last, (0...250).contains(fix.horizontalAccuracy) else { return }
        let point = [fix.coordinate.latitude,fix.coordinate.longitude].map { ($0 * 1000).rounded() / 1000 }
        let date = fix.timestamp
        let accuracy = fix.horizontalAccuracy
        Task { @MainActor [weak self] in
            self?.receive(point, date: date, accuracy: accuracy)
        }
    }
    private func receive(_ point: [Double], date: Date, accuracy: Double) {
        guard active, !sending, let key = token, date >= started,
              Date().timeIntervalSince(last) >= 12, (0...12).contains(-date.timeIntervalSinceNow) else { return }
        sending = true
        last = Date()
        let attempt = generation
        let sampled = Int64(date.timeIntervalSince1970 * 1000)
        Task {
            guard generation == attempt else { return }
            do {
                let reply = try await post(["op":"fix","token":key,"point":point,"sampled":sampled,"accuracy":accuracy])
                guard generation == attempt else { return }
                guard let expiry = reply["expires"] as? NSNumber else { throw URLError(.badServerResponse) }
                let until = Date(timeIntervalSince1970: expiry.doubleValue / 1000)
                guard until > Date(), until.timeIntervalSince(date) <= 45.1 else { throw URLError(.badServerResponse) }
                validUntil = until
                sending = false
                message = "Location update accepted"
                armTimeout()
            } catch {
                if generation == attempt { stop("Sharing stopped. Check the trip and reconnect.") }
            }
        }
    }
}
