import UIKit
import Capacitor
import FirebaseCore

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Firebase (Cloud Messaging) must be configured before any push work.
        FirebaseApp.configure()

        // Never inherit a stale landscape flag across app launches.
        UserDefaults.standard.set(false, forKey: "forceLandscape")
        return true
    }

    // Portrait is the app default. Landscape is enabled only by an active
    // native video player through the forceLandscape preference.
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        if UserDefaults.standard.bool(forKey: "forceLandscape") {
            return .landscape
            
        }

        if let bridgeViewController = window?.rootViewController as? CAPBridgeViewController {
            var mask: UIInterfaceOrientationMask = []

            for orientation in bridgeViewController.supportedOrientations {
                switch orientation {
                case UIInterfaceOrientation.portrait.rawValue:
                    mask.insert(.portrait)
                case UIInterfaceOrientation.portraitUpsideDown.rawValue:
                    mask.insert(.portraitUpsideDown)
                case UIInterfaceOrientation.landscapeLeft.rawValue:
                    mask.insert(.landscapeLeft)
                case UIInterfaceOrientation.landscapeRight.rawValue:
                    mask.insert(.landscapeRight)
                default:
                    break
                }
            }

            if mask.rawValue != 0 {
                return mask
            }
        }

        if UIDevice.current.userInterfaceIdiom == .pad {
            return .allButUpsideDown
        }
        return .portrait
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    // MARK: - Push notifications (APNs -> Capacitor Push Notifications plugin)

    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        // Log the raw APNs device token (hex) to help debugging native registration.
        let hexToken = deviceToken.map { String(format: "%02.2hhx", $0) }.joined()
        print("[APNS] didRegisterForRemoteNotificationsWithDeviceToken: \(hexToken)")
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications,
                        object: deviceToken)
    }

    func application(_ application: UIApplication,
                     didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("[APNS] didFailToRegisterForRemoteNotificationsWithError: \(error)")
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications,
                        object: error)
    }

    // Silent / data-only pushes delivered while the app is backgrounded.
    func application(_ application: UIApplication,
                     didReceiveRemoteNotification userInfo: [AnyHashable: Any],
                     fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        completionHandler(.newData)
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
