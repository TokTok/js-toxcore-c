package chat.tox.jstox

import com.margelo.nitro.app.background.ConnectionService
import com.margelo.nitroui.runtime.NitroActivity

class MainActivity : NitroActivity() {
  override val sharesRuntime = true
  override val runsInBackground: Boolean
    get() = ConnectionService.running
}
