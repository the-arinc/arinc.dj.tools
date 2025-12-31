_helpers.Log("Processing " + _vars.tracksSelected.length + " track(s) for blank drop cue conversion.");

var tracksUpdated = 0;
var tracksSkipped = 0;

// Helper function: Check if cue is a loop (type === "5")
// Copied from main codebase for consistency
function isLoop(cue) {
  if (!cue) {
    return false;
  }

  if (cue.type === undefined || cue.type === null) {
    return false;
  }

  return String(cue.type) === "5";
}

for (var trackIndex = 0; trackIndex < _vars.tracksSelected.length; trackIndex++) {
  var track = _vars.tracksSelected[trackIndex];

  var cueCount = (track && track.cuepoints) ? track.cuepoints.length : 0;
  _helpers.Log("Checking track \"" + track.artist + " - " + track.title + "\": " + cueCount + " cuepoints.");

  var didUpdateThisTrack = false;
  var shouldSkipThisTrack = false;

  var cues = track.cuepoints || [];

  // Need at least 4 cuepoints
  if (cues.length < 4) {
    _helpers.Log("Track has fewer than 4 cuepoints, skipping.");
    shouldSkipThisTrack = true;
  }

  // Validate names
  var name0 = "";
  var name1 = "";
  var name2 = "";
  var name3 = "";

  if (!shouldSkipThisTrack) {
    name0 = (cues[0] && cues[0].name) ? cues[0].name : "";
    name1 = (cues[1] && cues[1].name) ? cues[1].name : "";
    name2 = (cues[2] && cues[2].name) ? cues[2].name : "";
    name3 = (cues[3] && cues[3].name) ? cues[3].name : "";

    var allBlank = (name0 === "" && name1 === "" && name2 === "" && name3 === "");
    var allCueN = (name0 === "Cue 1" && name1 === "Cue 2" && name2 === "Cue 3" && name3 === "Cue 4");

    if (!allBlank && !allCueN) {
      _helpers.Log(
        "Cuepoint names don't match criteria. Expected all blank or \"Cue 1-4\". Got: \"" +
          name0 + "\", \"" + name1 + "\", \"" + name2 + "\", \"" + name3 + "\""
      );
      shouldSkipThisTrack = true;
    } else {
      _helpers.Log("Names match criteria (" + (allBlank ? "blank" : "Cue N") + "). Checking colors...");
    }
  }

  // Validate colors
  var c0 = null;
  var c1 = null;
  var c2 = null;
  var c3 = null;

  if (!shouldSkipThisTrack) {
    c0 = cues[0] ? cues[0].color : null;
    c1 = cues[1] ? cues[1].color : null;
    c2 = cues[2] ? cues[2].color : null;
    c3 = cues[3] ? cues[3].color : null;

    _helpers.Log("Colors found - c0: \"" + c0 + "\", c1: \"" + c1 + "\", c2: \"" + c2 + "\", c3: \"" + c3 + "\"");

    if (!c0 || !c1 || !c2 || !c3) {
      _helpers.Log("One or more cuepoints missing color data, skipping track.");
      shouldSkipThisTrack = true;
    }
  }

  // Check color pattern
  if (!shouldSkipThisTrack) {
    var c0Ok = (c0 === "violet" || c0 === "blue_violet" || c0 === "violet_light");
    if (!c0Ok) {
      _helpers.Log("Cuepoint[0] color mismatch. Expected violet/blue_violet/violet_light, got \"" + c0 + "\"");
      shouldSkipThisTrack = true;
    }
  }

  if (!shouldSkipThisTrack) {
    if (c1 !== "green") {
      _helpers.Log("Cuepoint[1] color mismatch. Expected green, got \"" + c1 + "\"");
      shouldSkipThisTrack = true;
    }
  }

  if (!shouldSkipThisTrack) {
    var c2Ok = (c2 === "violet" || c2 === "blue_violet" || c2 === "violet_light");
    if (!c2Ok) {
      _helpers.Log("Cuepoint[2] color mismatch. Expected violet/blue_violet/violet_light, got \"" + c2 + "\"");
      shouldSkipThisTrack = true;
    }
  }

  if (!shouldSkipThisTrack) {
    if (c3 !== "green") {
      _helpers.Log("Cuepoint[3] color mismatch. Expected green, got \"" + c3 + "\"");
      shouldSkipThisTrack = true;
    }
  }

  // Apply changes
  if (!shouldSkipThisTrack) {
    _helpers.Log("Track matches criteria. Applying cue conversions...");

    // Cuepoint[0]: purple/lilac → green memory cue "'-32D1"
    if (!cues[0].data) { cues[0].data = {}; }
    if (!cues[0].data.rekordbox) { cues[0].data.rekordbox = {}; }
    cues[0].data.rekordbox.originalNum = -1;
    cues[0].name = "'-32D1";
    cues[0].color = "green";

    // Cuepoint[1]: green → green hot cue "D1"
    cues[1].name = "D1";

    // Cuepoint[2]: purple/lilac → yellow memory cue "'-32D2"
    if (!cues[2].data) { cues[2].data = {}; }
    if (!cues[2].data.rekordbox) { cues[2].data.rekordbox = {}; }
    cues[2].data.rekordbox.originalNum = -1;
    cues[2].name = "'-32D2";
    cues[2].color = "yellow";

    // Cuepoint[3]: green → yellow hot cue "D2"
    cues[3].name = "D2";
    cues[3].color = "yellow";

    // Find loop with highest startTime (chronologically last loop)
    // Per Lexicon API: startTime is required number($float) in seconds
    var latestLoopIndex = -1;
    var latestStartTime = -1;

    _helpers.Log("Scanning for loops in track...");
    for (var i = 0; i < cues.length; i++) {
      if (isLoop(cues[i])) {
        var loopName = (cues[i].name) ? cues[i].name : "(blank)";
        var startTime = cues[i].startTime;
        
        // Build log message
        var startTimeStr = "undefined";
        if (startTime !== undefined && startTime !== null && typeof startTime === "number") {
          startTimeStr = startTime.toFixed(3) + "s";
        }
        
        _helpers.Log("  Found loop at index " + i + ": name=\"" + loopName + "\", startTime=" + startTimeStr);

        // Track loop with highest startTime
        if (startTime !== undefined && startTime !== null && typeof startTime === "number") {
          if (startTime > latestStartTime) {
            latestStartTime = startTime;
            latestLoopIndex = i;
          }
        }
      }
    }

    // Apply emergency loop configuration if found
    if (latestLoopIndex !== -1) {
      var emrgLoop = cues[latestLoopIndex];
      var oldName = (emrgLoop.name) ? emrgLoop.name : "(blank)";
      var oldColor = (emrgLoop.color) ? emrgLoop.color : "(none)";
      
      _helpers.Log("Found latest loop at index " + latestLoopIndex + " (startTime: " + latestStartTime.toFixed(3) + "s)");
      _helpers.Log("  Old: name=\"" + oldName + "\", color=\"" + oldColor + "\"");
      
      // Set as memory cue (rekordbox.originalNum = -1)
      if (!emrgLoop.data) { emrgLoop.data = {}; }
      if (!emrgLoop.data.rekordbox) { emrgLoop.data.rekordbox = {}; }
      emrgLoop.data.rekordbox.originalNum = -1;
      
      // Update name and color
      emrgLoop.name = "'EMRG";
      emrgLoop.color = "orange";
      
      _helpers.Log("  New: name=\"'EMRG\", color=\"orange\", memory=true");
    } else {
      _helpers.Log("No loops found in track to rename to EMRG (non-destructive: continuing)");
    }

    track.cuepoints = cues;

    didUpdateThisTrack = true;
    _helpers.Log("Track updated successfully.");
  }

  // Update counters
  if (didUpdateThisTrack) {
    tracksUpdated++;
  } else {
    tracksSkipped++;
  }
}

_helpers.Log("Conversion complete: " + tracksUpdated + " track(s) updated, " + tracksSkipped + " track(s) skipped.");
