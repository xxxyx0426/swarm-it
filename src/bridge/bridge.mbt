///|
/// Host API shared by Node and the browser. No simulation data lives in JS.
#export_name("dispatch")
pub fn dispatch(text : String) -> String {
  @driver.dispatch(text)
}
