import UIKit
import Capacitor

final class CopticBridgeController: CAPBridgeViewController {
    let library = OfflineLibraryPlugin()

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(library)
        bridge?.registerPluginInstance(CopticFilesPlugin())
        bridge?.registerPluginInstance(CopticLiteRTPlugin())
        bridge?.registerPluginInstance(CopticSystemAIPlugin())
        bridge?.registerPluginInstance(CopticSpeechPlugin())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // Reuse the storyboard's bridge. Creating a second one loads the web app twice.
        if window == nil { window = UIWindow(windowScene: windowScene) }
        if window?.rootViewController == nil { window?.rootViewController = CopticBridgeController() }
        window?.makeKeyAndVisible()

        if connectionOptions.urlContexts.contains(where: { $0.url.isFileURL }) {
            // Keep private document paths out of Capacitor's generic appUrlOpen event.
            self.scene(scene, openURLContexts: connectionOptions.urlContexts)
            for activity in connectionOptions.userActivities {
                self.scene(scene, continue: activity)
            }
        } else {
            SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        let links = URLContexts.filter { !$0.url.isFileURL }
        if !links.isEmpty {
            SceneDelegateProxy.shared.scene(scene, openURLContexts: links)
        }
        let files = URLContexts.map(\.url).filter(\.isFileURL)
        if !files.isEmpty, let controller = window?.rootViewController as? CopticBridgeController {
            controller.library.receive(files)
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
