// Diagnostic tool to display ALL cuepoint information for selected tracks
// Enhanced to show EVERY property and nested object
// Useful for discovering undocumented API fields like active loop flags

_helpers.Log("=== ENHANCED CUEPOINT DIAGNOSTIC TOOL ===");
_helpers.Log("Analyzing " + _vars.tracksSelected.length + " track(s)...");
_helpers.Log("This will dump ALL cuepoint properties to find hidden flags\n");

// Type mapping for readability
var typeMap = {
  "1": "Normal cue",
  "2": "Fade-in",
  "3": "Fade-out", 
  "4": "Load marker",
  "5": "Loop"
};

// Helper function to recursively log all object properties
function logAllProperties(obj, indent) {
  if (indent === undefined) indent = "    ";
  
  if (obj === null || obj === undefined) {
    _helpers.Log(indent + "(null or undefined)");
    return;
  }
  
  if (typeof obj !== 'object') {
    _helpers.Log(indent + obj + " (" + typeof obj + ")");
    return;
  }
  
  for (var key in obj) {
    if (obj.hasOwnProperty(key)) {
      var value = obj[key];
      var valueType = typeof value;
      
      if (value === null) {
        _helpers.Log(indent + key + ": null");
      } else if (valueType === 'object' && !Array.isArray(value)) {
        _helpers.Log(indent + key + ": {");
        logAllProperties(value, indent + "  ");
        _helpers.Log(indent + "}");
      } else if (Array.isArray(value)) {
        _helpers.Log(indent + key + ": [" + value.length + " items]");
        if (value.length > 0 && value.length <= 10) {
          for (var i = 0; i < value.length; i++) {
            _helpers.Log(indent + "  [" + i + "]: " + JSON.stringify(value[i]));
          }
        }
      } else {
        _helpers.Log(indent + key + ": " + value + " (" + valueType + ")");
      }
    }
  }
}

var totalTracks = 0;
var totalCues = 0;

for (var trackIdx = 0; trackIdx < _vars.tracksSelected.length; trackIdx++) {
  var track = _vars.tracksSelected[trackIdx];
  totalTracks++;
  
  _helpers.Log("\n================================================================================");
  _helpers.Log("TRACK " + totalTracks + ": \"" + track.artist + " - " + track.title + "\"");
  _helpers.Log("================================================================================");
  
  var cues = track.cuepoints || [];
  
  if (cues.length === 0) {
    _helpers.Log("No cuepoints found in this track.");
    continue;
  }
  
  _helpers.Log("Total cuepoints: " + cues.length + "\n");
  
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i];
    totalCues++;
    
    // Get basic properties
    var name = cue.name || "(empty)";
    var type = cue.type || "unknown";
    var typeDesc = typeMap[type] || "Unknown type (" + type + ")";
    var color = cue.color || "(no color)";
    var position = cue.position !== undefined ? cue.position : "undefined";
    
    // Check for memory cue (Rekordbox specific)
    var isMemoryCue = false;
    if (cue.data && cue.data.rekordbox && cue.data.rekordbox.originalNum === -1) {
      isMemoryCue = true;
    }
    
    // Determine status
    var statusLine = "";
    if (type === "5" && isMemoryCue) {
      statusLine = "Memory Loop";
    } else if (type === "5" && !isMemoryCue) {
      statusLine = "Hot Cue Loop";
    } else if (isMemoryCue) {
      statusLine = "Memory Cue";
    } else {
      statusLine = "Hot Cue";
    }
    
    // Log basic info
    _helpers.Log("--------------------------------------------------------------------------------");
    _helpers.Log("[" + i + "] \"" + name + "\" - " + typeDesc + " - " + color + " - Position: " + position + " - " + statusLine);
    _helpers.Log("--------------------------------------------------------------------------------");
    
    // Now dump ALL properties recursively
    _helpers.Log("  ALL PROPERTIES:");
    logAllProperties(cue, "    ");
    _helpers.Log("");
  }
}

// Final summary
_helpers.Log("\n================================================================================");
_helpers.Log("DIAGNOSTIC COMPLETE");
_helpers.Log("================================================================================");
_helpers.Log("Tracks analyzed: " + totalTracks);
_helpers.Log("Total cuepoints: " + totalCues);
_helpers.Log("");
_helpers.Log("Look for properties like:");
_helpers.Log("  - isActive, active, enabled");
_helpers.Log("  - loopActive, activeLoop");
_helpers.Log("  - Any boolean flags on loops");
_helpers.Log("  - Properties in cue.data or nested objects");
