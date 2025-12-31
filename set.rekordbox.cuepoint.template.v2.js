/**
 * Set Rekordbox Cuepoint Template
 * ============================================================================
 * Standardizes DJ track cuepoints for CDJ2000NXS2+ workflow with Rekordbox integration
 * 
 * Documentation:
 * - Lexicon Plugin API: https://www.lexicondj.com/docs/developers/plugin
 * - Lexicon Local API: https://www.lexicondj.com/docs/developers/api#/Track/get_track
 * 
 * JAVASCRIPT LIMITATIONS (Preprocessing Stage):
 *   - Use curly brackets for all if-statements: if (condition) { ... }
 *   - DO NOT use do...while loops
 *   - DO NOT use trailing semicolons after loops/brackets: avoid }; or );
 *   - Use explicit object keys: { key: value } not { key }
 *   - Avoid break/continue in loops; use filtering or conditional logic instead
 * 
 * SECURITY RESTRICTIONS (Sandboxed Environment):
 *   - Cannot use require() or import
 *   - Cannot access window or document objects
 *   - Network requests must whitelist domains in config.permissions.network
 * 
 * CORE FEATURES:
 *   - Fully user-configurable cue naming (prefix/suffix/wrapper with ANY characters)
 *   - User-definable cue types (hot vs memory) for each cue
 *   - User-enabled cue requirements (enable/disable specific cue types)
 *   - Optional legacy format migration (one-time conversion)
 *   - Rekordbox-compatible color mapping and normalization
 *   - User-configurable color assignments
 *   - User-definable reserved positions
 *   - Configurable blank drop detection
 *   - Configurable template completeness thresholds
 *   - Configurable custom tag labels
 *   - Full track diagnostic logging for debugging
 *   - Manages hot (0-7) vs memory (8+) cue positioning
 *   - Creates HOT EMRG mirror of memory EMRG loop at [7]
 * 
 * BEHAVIOR:
 *   - NON-DESTRUCTIVE: Never deletes/moves existing cues without user action
 *   - PHASES: 1→2→3→4→5→6
 * 
 * ============================================================================
 */
// Version of plugin to ensure running latest for diagnostic purposes in the logfile.
const PLUGIN_VERSION = "v2.2.5";

const typeMap = {"1": "Normal cue", "2": "Fade-in", "3": "Fade-out", "4": "Load marker", "5": "Loop"};

// ============================================================================
// USER CONFIGURATION FROM _settings (GLOBAL VARIABLES)
// ============================================================================

var memoryFormatMode;
var memoryFormatPrefix;
var memoryFormatSuffix;
var memoryFormatWrapStart;
var memoryFormatWrapEnd;
var legacyMemoryFormatEnabled;
var legacyMemoryFormatMode;
var legacyMemoryFormatPrefix;
var legacyMemoryFormatSuffix;
var legacyMemoryFormatWrapStart;
var legacyMemoryFormatWrapEnd;
var templatePartialThreshold;
var customTagCategory;
var customTagComplete;
var customTagPartial;
var customTagError;
var genericLoopColor;
var timingToleranceMs;
var minus32Enabled;
var minus32Prefix;
var minus32IsMemory;
var blankDropDetectionEnabled;
var blankDropColorPattern;
var cueTypes;
var mixMarkers;

// ============================================================================
// LOAD USER CONFIGURATION
// ============================================================================
/**
 * Load all user settings from _settings into global variables
 */
function loadUserConfig() {
  memoryFormatMode = _settings["Memory Cue Format"] || "prefix";
  memoryFormatPrefix = _settings["Memory Cue Prefix"] || "'";
  memoryFormatSuffix = _settings["Memory Cue Suffix"] || "'";
  memoryFormatWrapStart = _settings["Memory Cue Wrapper Start"] || "| ";
  memoryFormatWrapEnd = _settings["Memory Cue Wrapper End"] || " |";
  legacyMemoryFormatEnabled = _settings["Legacy Memory Cue Format Enabled"] || "false";
  legacyMemoryFormatMode = _settings["Legacy Memory Cue Format Mode"] || "prefix";
  legacyMemoryFormatPrefix = _settings["Legacy Memory Cue Prefix"] || "'";
  legacyMemoryFormatSuffix = _settings["Legacy Memory Cue Format Suffix"] || "'";
  legacyMemoryFormatWrapStart = _settings["Legacy Memory Cue Wrapper Start"] || "'";
  legacyMemoryFormatWrapEnd = _settings["Legacy Memory Cue Wrapper End"] || "'";
  templatePartialThreshold = parseFloat(_settings["Template Completion Threshold"]) || 0.7;
  customTagCategory = _settings["Custom Tag Category"] || "Lexicon";
  customTagComplete = _settings["Complete Template Tag"] || "LXC Cue Complete";
  customTagPartial = _settings["Partial Template Tag"] || "LXC Cue Partial";
  customTagError = _settings["Error Template Tag"] || "LXC Cue Error";
  genericLoopColor = _settings["Loop Default Color"] || "orange";
  timingToleranceMs = parseInt(_settings["Timing Tolerance (ms)"]) || 2;
  minus32Enabled = _settings["Enable Minus 32 Cues"] === "true";
  minus32Prefix = _settings["Minus 32 Prefix"] || "-32";
  minus32IsMemory = _settings["Minus 32 Cues Are Memory"] === "true";
  blankDropDetectionEnabled = _settings["Enable Blank Drop Detection"] === "true";
  blankDropColorPattern = (_settings["Blank Drop Color Pattern"] || "violet, purple, violet_light, green, lime").split(",").map(function(s) { return s.trim() });

  cueTypes = {
    DROP1: {
      enabled: _settings["Drop 1 Enabled"] !== "false",
      name: _settings["Drop 1 Cue Name"] || "D1",
      isMemory: _settings["Drop 1 Cue Is Memory"] === "true",
      color: _settings["Drop 1 Cue Color"] || "green",
      reservedPosition: parseInt(_settings["Drop 1 Cue Position"]) || 2,
      aliases: (_settings["Drop 1 Cue Aliases"] || "drop 1,drop1").split(",").map(function(s) { return s.trim() })
    },
    DROP2: {
      enabled: _settings["Drop 2 Enabled"] !== "false",
      name: _settings["Drop 2 Cue Name"] || "D2",
      isMemory: _settings["Drop 2 Cue Is Memory"] === "true",
      color: _settings["Drop 2 Cue Color"] || "yellow",
      reservedPosition: parseInt(_settings["Drop 2 Cue Position"]) || 6,
      aliases: (_settings["Drop 2 Cue Aliases"] || "drop 2,drop2").split(",").map(function(s) { return s.trim() })
    },
    INTRO: {
      enabled: _settings["Intro Enabled"] !== "false",
      name: _settings["Intro Cue Name"] || "INTRO",
      isMemory: _settings["Intro Cue Is Memory"] === "true",
      color: _settings["Intro Cue Color"] || "blue",
      aliases: (_settings["Intro Cue Aliases"] || "start,start cue").split(",").map(function(s) { return s.trim() })
    },
    BREAKDOWN: {
      enabled: _settings["Breakdown Enabled"] !== "false",
      name: _settings["Breakdown Cue Name"] || "BRKD",
      isMemory: _settings["Breakdown Cue Is Memory"] === "true",
      color: _settings["Breakdown Cue Color"] || "violet",
      aliases: (_settings["Breakdown Cue Aliases"] || "breakdown,break").split(",").map(function(s) { return s.trim() })
    },
    END: {
      enabled: _settings["End Enabled"] !== "false",
      name: _settings["End Cue Name"] || "END",
      isMemory: _settings["End Cue Is Memory"] === "true",
      color: _settings["End Cue Color"] || "red",
      aliases: (_settings["End Cue Aliases"] || "outro,end / fade-out,end/fade-out").split(",").map(function(s) { return s.trim() })
    },
    EMERGENCY: {
      enabled: _settings["Emergency Enabled"] !== "false",
      name: _settings["Emergency Cue Name"] || "EMRG",
      isMemory: _settings["Emergency Cue Is Memory"] === "true",
      color: _settings["Emergency Cue Color"] || "orange",
      isLoop: _settings["Emergency Cue Is Loop"] === "true",
      reservedPosition: parseInt(_settings["Emergency Cue Position"]) || 8,
      aliases: (_settings["Emergency Cue Aliases"] || "emergency,end loop").split(",").map(function(s) { return s.trim() })
    },
    HOT_EMERGENCY: {
      enabled: _settings["Hot Emergency Enabled"] !== "false",
      name: _settings["Hot Emergency Cue Name"] || "HOT EMRG",
      isMemory: _settings["Hot Emergency Cue Is Memory"] === "true",
      color: _settings["Hot Emergency Cue Color"] || "orange",
      isLoop: _settings["Hot Emergency Cue Is Loop"] === "true",
      reservedPosition: parseInt(_settings["Hot Emergency Cue Position"]) || 7
    }
  };

  mixMarkers = {
    IN: {
      enabled: _settings["Mix In Enabled"] !== "false",
      required: _settings["Mix In Required"] === "true",
      name: _settings["Mix In Cue Name"] || "MIX >",
      aliases: (_settings["Mix In Cue Aliases"] || "MIX IN").split(",").map(function(s) { return s.trim() }),
      isMemory: _settings["Mix In Cue Is Memory"] === "true",
      color: _settings["Mix In Cue Color"] || "aqua",
      reservedPosition: parseInt(_settings["Mix In Cue Position"]) || 0
    },
    OUT: {
      enabled: _settings["Mix Out Enabled"] !== "false",
      required: _settings["Mix Out Required"] === "true",
      name: _settings["Mix Out Cue Name"] || "MIX <",
      aliases: (_settings["Mix Out Cue Aliases"] || "MIX OUT").split(",").map(function(s) { return s.trim() }),
      isMemory: _settings["Mix Out Cue Is Memory"] === "true",
      color: _settings["Mix Out Cue Color"] || "magenta",
      reservedPosition: parseInt(_settings["Mix Out Cue Position"]) || 1
    }
  };
}


// ============================================================================
// CDJ-COMPATIBLE COLOR DEFINITIONS (LEXICON TERMINOLOGY)
// ============================================================================

/**
 * CDJ-compatible color palettes defined in Lexicon color enum terms
 * These are the ONLY colors this plugin will write to cue.color
 * Lexicon handles RGB conversion when syncing to Rekordbox/CDJs
 * 
 * Memory cues: 9 colors (limited CDJ palette)
 * Hot cues: 16 colors (full CDJ palette)
 */
const CDJ_COMPATIBLE_COLORS = {
  // Valid Lexicon colors for MEMORY CUES (9 colors compatible with CDJs)
  memory: [
    "magenta",      // Pink on CDJs
    "red",          // Red on CDJs
    "orange",       // Orange on CDJs
    "yellow",       // Yellow on CDJs
    "green",        // Green on CDJs
    "aqua",         // Aqua/Cyan on CDJs
    "blue",         // Blue on CDJs
    "violet",       // Purple on CDJs
    "white"         // No color on CDJs
  ],

  // Valid Lexicon colors for HOT CUES (16 colors compatible with CDJs)
  hot: [
    "magenta",      // Magenta on CDJs
    "violet",       // Purple on CDJs
    "violet_light", // Light purple on CDJs
    "blue",         // Blue on CDJs
    "blue_dark",    // Dark blue on CDJs
    "aqua",         // Cyan on CDJs
    "aqua_dark",    // Dark cyan on CDJs
    "teal",         // Teal on CDJs
    "green_dark",   // Dark teal on CDJs
    "green",        // Green on CDJs
    "lime",         // Lime on CDJs
    "yellow",       // Yellow on CDJs
    "yellow_dark",  // Dark yellow on CDJs
    "orange",       // Orange on CDJs
    "red",          // Red on CDJs
    "magenta_red"   // Hot pink on CDJs
  ]
};

/**
 * All valid Lexicon color enums (for reference)
 * Plugin will normalize any color to nearest CDJ-compatible equivalent
 */
const LEXICON_COLORS = [
  "red_dark", "red", "red_light", "red_orange", "orange", "beige",
  "yellow_dark", "yellow", "lime", "green_light", "green", "green_dark",
  "teal", "aqua", "aqua_dark", "blue_light", "blue", "blue_dark",
  "blue_violet", "violet", "violet_light", "magenta", "magenta_dark",
  "magenta_red", "grey_light", "grey_dark", "black", "white"
];


// ============================================================================
// COLOR NORMALIZATION AND MAPPING
// ============================================================================



/**
 * Normalize any Lexicon color to nearest CDJ-compatible Lexicon color
 * @param {string} lexiconColor - Lexicon color name (e.g., "green", "violet_light", "beige")
 * @param {boolean} isMemory - True if memory cue, false if hot cue
 * @returns {Object} { compatibleColor: string, wasNormalized: boolean, originalColor: string }
 */
function normalizeToCompatibleColor(lexiconColor, isMemory) {
  if (!lexiconColor) {
    return {
      compatibleColor: "white",
      wasNormalized: false,
      originalColor: lexiconColor
    };
  }

  var normalized = lexiconColor.toLowerCase().replace(/ /g, "_");
  var targetPalette = isMemory ? CDJ_COMPATIBLE_COLORS.memory : CDJ_COMPATIBLE_COLORS.hot;

  // Check if color is already CDJ-compatible
  var isCompatible = false;
  for (var i = 0; i < targetPalette.length; i++) {
    if (normalized === targetPalette[i]) {
      isCompatible = true;
    }
  }

  if (isCompatible) {
    return {
      compatibleColor: normalized,
      wasNormalized: false,
      originalColor: lexiconColor
    };
  }

  // Map unsupported Lexicon colors to nearest CDJ-compatible equivalent
  var compatibleColor = normalized;

  // Red family
  if (normalized === "red_dark") { compatibleColor = "red"; }
  if (normalized === "red_light") { compatibleColor = isMemory ? "magenta" : "magenta_red"; }
  if (normalized === "red_orange") { compatibleColor = "orange"; }

  // Yellow family
  if (normalized === "beige") { compatibleColor = "yellow"; }
  if (normalized === "green_light") { compatibleColor = isMemory ? "green" : "lime"; }

  // Blue family
  if (normalized === "blue_light") { compatibleColor = "blue"; }
  if (normalized === "blue_violet") { compatibleColor = "violet"; }

  // Magenta family
  if (normalized === "magenta_dark") { compatibleColor = "magenta"; }

  // Grey/Black/White family
  if (normalized === "grey_light") { compatibleColor = isMemory ? "white" : "violet_light"; }
  if (normalized === "grey_dark") { compatibleColor = isMemory ? "violet" : "blue_dark"; }
  if (normalized === "black") { compatibleColor = isMemory ? "violet" : "blue_dark"; }

  // Ensure result is in the target palette
  var finalIsCompatible = false;
  for (var i = 0; i < targetPalette.length; i++) {
    if (compatibleColor === targetPalette[i]) {
      finalIsCompatible = true;
    }
  }

  if (!finalIsCompatible) {
    // Ultimate fallback – white is valid "no color" for both hot and memory
    compatibleColor = "white";
  }

  return {
    compatibleColor: compatibleColor,
    wasNormalized: true,
    originalColor: lexiconColor
  };
}




/**
 * Normalize cue color to CDJ-compatible Lexicon color
 * Ensures all cue.color values are valid Lexicon enums that work with CDJs
 * @param {Object} cue - Cue object
 * @param {number} index - Cue index for logging
 * @param {Array} changes - Changes array for logging
 * @returns {boolean} True if color was changed
 */
function normalizeColor(cue, index, changes) {
  if (!cue || !cue.color) return false;

  var isMem = isMemoryCue(cue);
  var colorResult = normalizeToCompatibleColor(cue.color, isMem);

  if (colorResult.compatibleColor !== cue.color) {
    var oldColor = cue.color;
    cue.color = colorResult.compatibleColor;

    var changeMsg = "Cue[" + index + "] \"" + (cue.name || "(unnamed)") + "\": color \"" + oldColor + "\" -> \"" + colorResult.compatibleColor + "\"";

    if (colorResult.wasNormalized) {
      changeMsg += " (normalized to CDJ-compatible Lexicon color)";
      _helpers.Log("  ⚠️  " + changeMsg);
    } else {
      _helpers.Log("     " + changeMsg);
    }

    changes.push(changeMsg);
    return true;
  }

  return false;
}



// ============================================================================
// RESERVED POSITION CONFLICT DETECTION
// ============================================================================

/**
 * Validate that all reserved positions are unique (non-conflicting)
 * Prevents silent cuepoint overwrites from position conflicts
 * @returns {boolean} True if all positions valid, false if conflicts found
 */
function validateReservedPositions() {
  var positionMap = {};
  var conflicts = [];

  if (mixMarkers.IN.enabled && mixMarkers.IN.reservedPosition !== undefined) {
    var pos = mixMarkers.IN.reservedPosition;
    if (positionMap[pos]) {
      conflicts.push("Position [" + pos + "]: " + mixMarkers.IN.name + " conflicts with " + positionMap[pos]);
    } else {
      positionMap[pos] = mixMarkers.IN.name;
    }
  }

  if (mixMarkers.OUT.enabled && mixMarkers.OUT.reservedPosition !== undefined) {
    var pos = mixMarkers.OUT.reservedPosition;
    if (positionMap[pos]) {
      conflicts.push("Position [" + pos + "]: " + mixMarkers.OUT.name + " conflicts with " + positionMap[pos]);
    } else {
      positionMap[pos] = mixMarkers.OUT.name;
    }
  }

  for (var key in cueTypes) {
    if (cueTypes.hasOwnProperty(key)) {
      var cueType = cueTypes[key];
      if (cueType.enabled && cueType.reservedPosition !== undefined) {
        var pos = cueType.reservedPosition;
        if (positionMap[pos]) {
          conflicts.push("Position [" + pos + "]: " + cueType.name + " conflicts with " + positionMap[pos]);
        } else {
          positionMap[pos] = cueType.name;
        }
      }
    }
  }

  if (conflicts.length > 0) {
    _helpers.Log("################################################################################");
    _helpers.Log("🔴 CONFIGURATION ERROR: RESERVED POSITION CONFLICTS");
    _helpers.Log("################################################################################");
    _helpers.Log("The following cue types have conflicting reserved positions:");
    _helpers.Log("(Two or more cue types assigned to the same position)");

    for (var i = 0; i < conflicts.length; i++) {
      _helpers.Log("  ❌ " + conflicts[i]);
    }

    // Enhanced guidance (FIX #4)
    _helpers.Log("--- SUGGESTED FIX ---");
    _helpers.Log("Each cue type must have a UNIQUE reservedPosition.");
    _helpers.Log("Valid position ranges:");
    _helpers.Log("  Hot Cues:     [0-7]   (8 slots)");
    _helpers.Log("  Memory Cues:  [8-15]  (8 slots)");
    _helpers.Log("Example valid configuration:");
    _helpers.Log("  CONFIG.positions.MIX_IN  = 0");
    _helpers.Log("  CONFIG.positions.DROP1   = 2");
    _helpers.Log("  CONFIG.positions.DROP2   = 6");
    _helpers.Log("  CONFIG.positions.HOT_EMRG = 7");
    _helpers.Log("  CONFIG.positions.EMRG    = 8");
    _helpers.Log("After fixing CONFIG.positions and cueTypes / mixMarkers, run the script again.");
    _helpers.Log("################################################################################");

    return false;
  }

  _helpers.Log("✅ CONFIG validation passed.");
  return true;
}



// ============================================================================
// TRACK DIAGNOSTIC LOGGING (FIX #5: REFACTORED)
// ============================================================================

/**
 * Log track metadata (helper function)
 * @param {Object} track - Track object
 */
function logTrackMetadata(track) {
  _helpers.Log("--- METADATA ---");
  _helpers.Log("Title: " + (track.title || "(none)"));
  _helpers.Log("Artist: " + (track.artist || "(none)"));
  _helpers.Log("Album: " + (track.albumTitle || "(none)"));
  _helpers.Log("Label: " + (track.label || "(none)"));
  _helpers.Log("Genre: " + (track.genre || "(none)"));
}

/**
 * Log track technical information (helper function)
 * @param {Object} track - Track object
 */
function logTrackTechnical(track) {
  _helpers.Log("--- TECHNICAL ---");
  _helpers.Log("BPM: " + (track.bpm || "(none)"));
  _helpers.Log("Duration: " + (track.duration ? track.duration.toFixed(2) + "s" : "(none)"));
  _helpers.Log("Sample Rate: " + (track.sampleRate || "(none)"));
}

/**
 * Log cuepoint summary (helper function)
 * @param {Object} track - Track object
 */
function logCuepointSummary(track) {
  _helpers.Log("--- CUEPOINTS SUMMARY ---");
  if (track.cuepoints && track.cuepoints.length > 0) {
    var hotCount = 0;
    var memoryCount = 0;
    var loopCount = 0;

    for (var i = 0; i < track.cuepoints.length; i++) {
      var cue = track.cuepoints[i];
      if (isMemoryCue(cue)) memoryCount++;
      else hotCount++;
      if (isLoop(cue)) loopCount++;
    }

    _helpers.Log("Total: " + track.cuepoints.length + " (Hot: " + hotCount + ", Memory: " + memoryCount + ", Loops: " + loopCount + ")");
  } else {
    _helpers.Log("Total Cuepoints: 0");
  }
}

/**
 * Decode import source value to human-readable string
 * @param {number} importSource - Import source code from track
 * @returns {string} Human-readable import source
 */
function decodeImportSource(importSource) {
  // Based on Lexicon API documentation
  // -1 = Local/Manual, 0 = Rekordbox, 1 = Traktor, 2 = Serato, 3 = VirtualDJ, 4 = Engine DJ, 5 = djay
  var numSource = parseInt(importSource, 10);
  if (isNaN(numSource)) {
    return "Unknown (" + importSource + ")";
  }

  if (numSource === -1) return "Local/Manual";
  if (numSource === 0) return "Rekordbox";
  if (numSource === 1) return "Traktor";
  if (numSource === 2) return "Serato";
  if (numSource === 3) return "VirtualDJ";
  if (numSource === 4) return "Engine DJ";
  if (numSource === 5) return "djay";
  return "Unknown (" + numSource + ")";
}

/**
 * Get tag label from tag ID
 * @param {number} tagId - Tag ID
 * @returns {string} Tag label or empty string if not found
 */
function getTagLabel(tagId) {
  // Guard against _vars/customTags not being available
  if (typeof _vars === "undefined") { return "" }
  if (!_vars || !_vars.customTags) { return "" }

  for (var i = 0; i < _vars.customTags.length; i++) {
    var tag = _vars.customTags[i]
    if (tag && tag.id === tagId) {
      return tag.label || ""
    }
  }
  return ""
}




/**
 * Log complete track diagnostic data (all API fields)
 * Helps debug issues by showing full track state
 * @param {Object} track - Track object
 */
function logFullTrackDiagnostic(track) {
  var sep = "================================================================================";
  _helpers.Log(sep);
  _helpers.Log("FULL TRACK DIAGNOSTIC DATA");
  _helpers.Log(sep);

  // Core identification
  _helpers.Log("ID: " + (track.id || "(none)"));
  _helpers.Log("Type: " + (track.type || "(none)"));

  // Call refactored helper functions
  logTrackMetadata(track);
  logTrackTechnical(track);
  logCuepointSummary(track);

  // File information
  _helpers.Log("--- FILE INFO ---");
  _helpers.Log("File Path: " + (track.location || "(none)"));
  _helpers.Log("File Type: " + (track.fileType || "(none)"));
  _helpers.Log("File Size: " + (track.sizeBytes ? (track.sizeBytes / 1024 / 1024).toFixed(2) + " MB" : "(none)"));
  _helpers.Log("Date Added: " + (track.dateAdded || "(none)"));
  _helpers.Log("Date Modified: " + (track.dateModified || "(none)"));
  var numSource = parseInt(track.importSource, 10);
  var importSourceLabel = decodeImportSource(track.importSource);
  _helpers.Log("Import Source: " + importSourceLabel + " (" + (isNaN(numSource) ? "unknown" : numSource) + ")");



  // Ratings and flags
  _helpers.Log("--- RATINGS & FLAGS ---");
  _helpers.Log("Rating: " + (track.rating !== undefined ? track.rating : "(none)"));
  _helpers.Log("Play Count: " + (track.playCount !== undefined ? track.playCount : "(none)"));
  _helpers.Log("Last Played: " + (track.lastPlayed || "(none)"));
  _helpers.Log("Color: " + (track.color || "(none)"));

    // Tags - Enhanced to show labels (v2.0.6) with proper guards (v2.0.7)
    _helpers.Log("--- TAGS ---");
    if (track.tags && track.tags.length > 0) {
    _helpers.Log("Tags: " + track.tags.length + " tag(s)");
    for (var i = 0; i < track.tags.length; i++) {
      var tagId = track.tags[i]
      var tagLabel = getTagLabel(tagId)
      if (tagLabel) {
        _helpers.Log("  [" + i + "] Tag ID: " + tagId + ' "' + tagLabel + '"')
      } else {
        _helpers.Log("  [" + i + "] Tag ID: " + tagId)
      }
    }
  } else {
    _helpers.Log("Tags: (none)");
  }

  // Platform data - Enhanced to include Serato and djay (v2.0.6)
  _helpers.Log("--- PLATFORM DATA ---");
  if (track.data) {
    _helpers.Log("Data Object: Present");

    // Rekordbox
    if (track.data.rekordbox) {
      _helpers.Log("  Rekordbox Data:");
      for (var key in track.data.rekordbox) {
        if (track.data.rekordbox.hasOwnProperty(key)) {
          _helpers.Log("    " + key + ": " + JSON.stringify(track.data.rekordbox[key]));
        }
      }
    }

    // Serato
    if (track.data.serato) {
      _helpers.Log("  Serato Data:");
      for (var key in track.data.serato) {
        if (track.data.serato.hasOwnProperty(key)) {
          _helpers.Log("    " + key + ": " + JSON.stringify(track.data.serato[key]));
        }
      }
    }

    // Traktor
    if (track.data.traktor) {
      _helpers.Log("  Traktor Data:");
      for (var key in track.data.traktor) {
        if (track.data.traktor.hasOwnProperty(key)) {
          _helpers.Log("    " + key + ": " + JSON.stringify(track.data.traktor[key]));
        }
      }
    }

    // VirtualDJ
    if (track.data.virtualdj) {
      _helpers.Log("  VirtualDJ Data:");
      for (var key in track.data.virtualdj) {
        if (track.data.virtualdj.hasOwnProperty(key)) {
          _helpers.Log("    " + key + ": " + JSON.stringify(track.data.virtualdj[key]));
        }
      }
    }

    // djay (if available)
    if (track.data.djay) {
      _helpers.Log("  djay Data:");
      for (var key in track.data.djay) {
        if (track.data.djay.hasOwnProperty(key)) {
          _helpers.Log("    " + key + ": " + JSON.stringify(track.data.djay[key]));
        }
      }
    }

    // Engine DJ (if available)
    if (track.data.enginedj) {
      _helpers.Log("  Engine DJ Data:");
      for (var key in track.data.enginedj) {
        if (track.data.enginedj.hasOwnProperty(key)) {
          _helpers.Log("    " + key + ": " + JSON.stringify(track.data.enginedj[key]));
        }
      }
    }
  } else {
    _helpers.Log("Platform Data: (none)");
  }

  _helpers.Log(sep);
}



// ============================================================================
// NORMALIZATION HELPERS
// ============================================================================



/**
 * Normalize string for consistent matching (case-insensitive, trimmed, single spaces)
 * @param {string|null|undefined} str - Input string
 * @returns {string} Normalized string or empty string
 */
function normalize(str) {
  if (!str) return "";
  return str.toLowerCase().trim().replace(/\s+/g, ' ');
}



/**
 * Apply memory format based on CONFIG
 * @param {string} baseName - Base name without memory marker
 * @returns {string} Formatted memory cue name
 */
function applyMemoryFormat(baseName) {
  if (memoryFormatMode === "wrapper") {
    return memoryFormatWrapStart + baseName + memoryFormatWrapEnd;
  } else if (memoryFormatMode === "suffix") {
    return baseName + memoryFormatSuffix;
  } else {
    return memoryFormatPrefix + baseName;
  }
}



/**
 * Extract base name from a formatted cue name
 * @param {string} name - Formatted cue name
 * @param {Object} format - Format definition (memoryFormat or legacyMemoryFormat)
 * @returns {string|null} Base name if format matches, null otherwise
 */
function extractFromFormat(name, format) {
  if (!name || !format) return null;
  
  if (format.mode === "wrapper") {
    var startLen = format.wrapStart.length;
    var endLen = format.wrapEnd.length;
    if (name.substring(0, startLen) === format.wrapStart && 
        name.substring(name.length - endLen) === format.wrapEnd) {
      return name.substring(startLen, name.length - endLen).trim();
    }
  }
  else if (format.mode === "suffix") {
    var suffixLen = format.suffix.length;
    if (name.substring(name.length - suffixLen) === format.suffix) {
      return name.substring(0, name.length - suffixLen).trim();
    }
  }
  else {
    var prefixLen = format.prefix.length;
    if (name.substring(0, prefixLen) === format.prefix) {
      return name.substring(prefixLen).trim();
    }
  }
  
  return null;
}



/**
 * Check if name uses legacy format and needs migration
 * @param {string} name - Cue name
 * @returns {string|null} Base name if legacy format detected, null otherwise
 */
/**
 * Check if name uses legacy format and needs migration
 * @param {string} name - Cue name
 * @returns {string|null} Base name if legacy format detected, null otherwise
 */
function extractLegacyFormat(name) {
  if (!legacyMemoryFormatEnabled || !legacyMemoryFormatMode) {
    return null;
  }
  
  var legacyFormat = {
    mode: legacyMemoryFormatMode,
    prefix: legacyMemoryFormatPrefix,
    suffix: legacyMemoryFormatSuffix,
    wrapStart: legacyMemoryFormatWrapStart,
    wrapEnd: legacyMemoryFormatWrapEnd
  };
  
  return extractFromFormat(name, legacyFormat);
}




/**
 * Remove memory formatting from a cue name to get base name
 * @param {string} name - Formatted cue name
 * @returns {string} Base name without formatting
 */
function stripMemoryFormat(name) {
  if (!name) return "";
  
  // Try current format first
  var baseName = extractFromFormat(name, { mode: memoryFormatMode, prefix: memoryFormatPrefix, suffix: memoryFormatSuffix, wrapStart: memoryFormatWrapStart, wrapEnd: memoryFormatWrapEnd });
  if (baseName !== null) return baseName;
  
  // Try legacy format if defined
  baseName = extractLegacyFormat(name);
  if (baseName !== null) return baseName;
  
  return name;
}



/**
 * Check if name uses the configured memory format
 * @param {string} name - Cue name
 * @returns {boolean} True if formatted with current format
 */
function hasMemoryFormat(name) {
  return extractFromFormat(name, { mode: memoryFormatMode, prefix: memoryFormatPrefix, suffix: memoryFormatSuffix, wrapStart: memoryFormatWrapStart, wrapEnd: memoryFormatWrapEnd }) !== null;
}



// ============================================================================
// CUE TYPE CONFIGURATION HELPERS
// ============================================================================



/**
 * Get cue type configuration with memory formatting applied if needed
 * @param {string} cueTypeKey - Key from cueTypes (e.g., "INTRO")
 * @returns {Object|null} { name, isMemory, color, reservedPosition, isLoop, enabled, aliases }
 */
function getCueTypeConfig(cueTypeKey) {
  var cueType = cueTypes[cueTypeKey];
  if (!cueType || !cueType.enabled) return null;
  
  var name = cueType.name;
  if (cueType.isMemory) {
    name = applyMemoryFormat(name);
  }
  
  return {
    name: name,
    isMemory: cueType.isMemory,
    color: cueType.color,
    reservedPosition: cueType.reservedPosition,
    isLoop: cueType.isLoop || false,
    enabled: cueType.enabled,
    aliases: cueType.aliases || []
  };
}



/**
 * Get minus32 variant of a cue type
 * @param {string} cueTypeKey - Key from cueTypes (e.g., "DROP1")
 * @returns {Object|null} { name, isMemory, color }
 */
function getMinus32Config(cueTypeKey) {
  if (!minus32Enabled) return null;
  
  var cueType = cueTypes[cueTypeKey];
  if (!cueType || !cueType.enabled) return null;
  
  var baseName = minus32Prefix + cueType.name;
  
  // Apply memory formatting if -32 cues should be memory cues
  var name = minus32IsMemory ? applyMemoryFormat(baseName) : baseName;
  
  return {
    name: name,
    isMemory: minus32IsMemory,
    color: cueType.color
  };
}


// ============================================================================
// NULL GUARD HELPER FUNCTIONS (v2.0.1 FIXES)
// ============================================================================

/**
 * Get normalized EMERGENCY cue name safely
 * Guards against cueTypes.EMERGENCY being disabled or undefined
 * Prevents crashes when EMERGENCY cue type is disabled in CONFIG
 * @returns {string} Normalized EMERGENCY name or empty string if disabled
 */
function getNormalizedEmergencyName() {
  if (!cueTypes.EMERGENCY || !cueTypes.EMERGENCY.enabled) {
    return "";
  }
  return normalize(cueTypes.EMERGENCY.name);
}

/**
 * Check if a normalized cue name is an EMERGENCY cue
 * Handles both configured name and hardcoded fallback strings ("emrg", "emergency")
 * Safe for use when EMERGENCY is disabled
 * @param {string} normalizedName - Already-normalized cue name
 * @returns {boolean} True if this is an EMERGENCY cue
 */
function isEmergencyCue(normalizedName) {
  var normalizedEmrgName = getNormalizedEmergencyName();
  return (normalizedEmrgName && normalizedName === normalizedEmrgName) ||
         normalizedName.indexOf("emrg") !== -1 ||
         normalizedName.indexOf("emergency") !== -1;
}


// ============================================================================
// CUE TYPE DETECTION
// ============================================================================



/**
 * Detect if cue is a Rekordbox memory cue (originalNum === -1)
 * @param {Object|null|undefined} cue - Cue object
 * @returns {boolean} True if memory cue
 */
function isMemoryCue(cue) {
  if (!cue) {
    return false
  }

  if (!cue.data) {
    return false
  }

  if (!cue.data.rekordbox) {
    return false
  }

  if (cue.data.rekordbox.originalNum === undefined) {
    return false
  }

  return cue.data.rekordbox.originalNum === -1
}



/**
 * Check if cue is a loop (type === "5")
 * @param {Object|null|undefined} cue - Cue object
 * @returns {boolean} True if loop
 */
function isLoop(cue) {
  if (!cue) {
    return false
  }

  if (cue.type === undefined || cue.type === null) {
    return false
  }

  return String(cue.type) === "5"
}




// ============================================================================
// MEMORY CUE MANIPULATION
// ============================================================================



/**
 * Mark cue as memory cue (rekordbox.originalNum = -1)
 * @param {Object|null|undefined} cue - Cue object
 */
function setMemoryCue(cue) {
  if (!cue) {
    return
  }

  if (!cue.data) {
    cue.data = { }
  }

  if (!cue.data.rekordbox) {
    cue.data.rekordbox = { }
  }

  cue.data.rekordbox.originalNum = -1
}



/**
 * Clear memory cue flag (rekordbox.originalNum = 0)
 * @param {Object|null|undefined} cue - Cue object
 */
function clearMemoryCue(cue) {
  if (!cue) {
    return
  }

  if (!cue.data) {
    cue.data = { }
  }

  if (!cue.data.rekordbox) {
    cue.data.rekordbox = { }
  }

  cue.data.rekordbox.originalNum = 0
}



// ============================================================================
// TIMING HELPER (Configurable Tolerance)
// ============================================================================



/**
 * Compare two timestamps with floating-point tolerance
 * @param {number} t1 - First timestamp in seconds
 * @param {number} t2 - Second timestamp in seconds
 * @returns {boolean} True if times are within tolerance
 */
function timesMatch(t1, t2) {
  if (typeof t1 !== "number" || typeof t2 !== "number") {
    return false
  }

  return Math.abs(t1 - t2) <= timingToleranceMs
}



// ============================================================================
// BLANK DROP DETECTION HELPER
// ============================================================================



/**
 * Check if color matches any in the provided color list
 * @param {string} color - Color to check
 * @param {Array} colorList - Array of valid colors
 * @returns {boolean} True if color matches
 */
function colorMatchesAny(color, colorList) {
  if (!color || !colorList) { return false }

  var normalizedColor = normalize(color).replace(/_/g, " ")
  normalizedColor = normalize(normalizedColor)

  for (var i = 0; i < colorList.length; i++) {
    var candidate = normalize(colorList[i]).replace(/_/g, " ")
    candidate = normalize(candidate)

    if (normalizedColor === candidate) {
      return true
    }
  }

  return false
}




// ============================================================================
// VISUALIZATION HELPERS
// ============================================================================



/**
 * Convert color name to emoji square for logging
 * Based on Rekordbox color palette
 * @param {string|null|undefined} color - Color name
 * @returns {string} Emoji or empty string
 */
function getColorSquare(color) {
  if (!color) return "";
  var c = color.toLowerCase().replace(/ /g, "_");
  
  // Rekordbox Hot Cue colors
  if (c === "magenta") return "🩷";
  if (c === "purple") return "🟪";
  if (c === "purple_light") return "🟪";
  if (c === "blue" || c === "blue_dark") return "🟦";
  if (c === "cyan" || c === "cyan_dark") return "🩵";
  if (c === "teal" || c === "teal_dark") return "🩵";
  if (c === "green") return "🟩";
  if (c === "lime") return "🟩";
  if (c === "yellow" || c === "yellow_dark") return "🟨";
  if (c === "orange") return "🟧";
  if (c === "red") return "🟥";
  if (c === "hot_pink") return "🩷";
  
  // Rekordbox Memory Cue colors
  if (c === "pink") return "🩷";
  if (c === "aqua") return "🩵";
  if (c === "no_color") return "⬜";
  
  // Legacy Lexicon colors (for reference)
  if (c === "violet" || c === "violet_light") return "🟪";
  if (c === "white") return "⬜";
  
  return "";
}



/**
 * Log detailed cue information with emoji indicators
 * @param {Object} cue - Cue object
 * @param {number} index - Cue array index
 * @param {string} [prefix=""] - Log prefix
 */
function logCueDetails(cue, index, prefix) {
  if (prefix === undefined) prefix = "";
  if (!cue) {
  _helpers.Log(prefix + "[" + index + "] pos:" + index + " <EMPTY> | (no cue)");
  return
}
  var name = cue.name || "(empty)";
  var color = cue.color || "(no color)";
  var position = cue.position !== undefined ? cue.position : "undefined";
  var isMem = isMemoryCue(cue);
  var isLp = isLoop(cue);
  var isActiveLp = cue.activeLoop === true;
  var colorSq = getColorSquare(color);
  
  var typeLabel = "";
  if (isLp && isActiveLp && !isMem) {
    typeLabel = "Hot Loop (ACTIVE 🔁❗ - Performance mode only, NOT CDJ export compatible)";
  } else if (isLp && isActiveLp && isMem) {
    typeLabel = "Memory Loop (ACTIVE 🔁❗)";
  } else if (isLp && isMem) {
    typeLabel = "Memory Loop (inactive)";
  } else if (isLp && !isMem) {
    typeLabel = "Hot Loop";
  } else if (isMem) {
    typeLabel = "Memory Cue";
  } else {
    typeLabel = "Hot Cue";
  }
  
  _helpers.Log(prefix + "[" + index + "] pos:" + position + " \"" + name + "\" | " + typeLabel + " | " + color + " " + colorSq);
}



/**
 * Log complete track diagnostic
 * @param {Object} track - Track object
 * @param {string} title - Section title
 */
function logDiagnostic(track, title) {
  var sep = "================================================================================";
  _helpers.Log(sep);
  _helpers.Log(title);
  _helpers.Log(sep);
  _helpers.Log("Track: \"" + track.artist + " - " + track.title + "\"");
  _helpers.Log("Total cuepoints: " + track.cuepoints.length);
  for (var i = 0; i < track.cuepoints.length; i++) {
    if (track.cuepoints[i]) {  // ✅ guard against null AND undefined
      logCueDetails(track.cuepoints[i], i, "  ")
    }
  }
  _helpers.Log(sep);
}



// ============================================================================
// CUE NAME NORMALIZATION MAPPING (DYNAMIC, CONFIG-BASED)
// ============================================================================



/**
 * Map messy cue names to standardized names from CONFIG
 * Dynamically matches based on cueTypes aliases
 * Only returns enabled cue types
 * @param {string|null|undefined} name - Original cue name
 * @returns {string|null} Standardized name or null if no match
 */
function getNormalizedCueName(name) {
  // Normalize the incoming name (lowercase, trim, collapse whitespace)
  var n = normalize(name)

  // Strip any suffix like "(A)" from loops etc, then remove memory formatting
  // Example: "'EMRG (A)" -> "emrg"
  var baseName = n.split("(")[0].trim()
  var cleanName = stripMemoryFormat(baseName)

  // --------------------------------------------------------------------------
  // 1) Match “base” cue types (D1, D2, INTRO, BRKD, END, etc)
  // --------------------------------------------------------------------------
  for (var key in cueTypes) {
    if (cueTypes.hasOwnProperty(key)) {
      var cueType = cueTypes[key]

      // Skip disabled types (without using `continue`)
      if (cueType.enabled) {
        // Build the expected final name (applies memory formatting if applicable)
        var cueConfig = getCueTypeConfig(key)

        // If config is missing (or disabled), ignore it
        if (cueConfig) {
          // Check configured “canonical” name first - This is the BASE name without format
          var normalizedConfigName = normalize(cueType.name) 
          if (cleanName === normalizedConfigName) {
            return cueConfig.name
          }

          // Then check aliases (e.g. "drop 1", "drop1")
          if (cueType.aliases) {
            for (var i = 0; i < cueType.aliases.length; i++) {
              if (cleanName === normalize(cueType.aliases[i])) {
                return cueConfig.name
              }
            }
          }
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2) Match “minus32” variants (-32D1, -32BRKD, etc)
  // --------------------------------------------------------------------------
  if (minus32Enabled) {
    for (var key in cueTypes) {
      if (cueTypes.hasOwnProperty(key)) {
        var cueType = cueTypes[key]

        if (cueType.enabled) {
          var m32Config = getMinus32Config(key)

          // Only proceed if minus32 variant is enabled and available
          if (m32Config) {
            // Match "-32" + configured name, with and without a space
            var minus32Pattern = normalize(minus32Prefix + cueType.name)
            var minus32PatternSpaced = normalize(minus32Prefix + " " + cueType.name)

            if (cleanName === minus32Pattern || cleanName === minus32PatternSpaced) {
              return m32Config.name
            }

            // Match "-32" + aliases, with and without a space
            if (cueType.aliases) {
              for (var i = 0; i < cueType.aliases.length; i++) {
                var minus32Alias = normalize(minus32Prefix + cueType.aliases[i])
                var minus32AliasSpaced = normalize(minus32Prefix + " " + cueType.aliases[i])

                if (cleanName === minus32Alias || cleanName === minus32AliasSpaced) {
                  return m32Config.name
                }
              }
            }
          }
        }
      }
    }
  }

  // No match found
  return null
}




/**
 * Determine if normalized cue should be marked as memory cue
 * Checks cueTypes for user-defined settings
 * @param {string} normalizedName - Standardized cue name
 * @returns {boolean} True if should be memory cue
 */
function shouldBeMemoryCue(normalizedName) {
  // Check all cue types
  for (var key in cueTypes) {
    if (cueTypes.hasOwnProperty(key)) {
      var cueConfig = getCueTypeConfig(key);
      if (cueConfig && cueConfig.name === normalizedName) {
        return cueConfig.isMemory;
      }
    }
  }
  
  // Check minus32 variants
  if (minus32Enabled) {
    for (var key in cueTypes) {
      if (cueTypes.hasOwnProperty(key)) {
        var m32Config = getMinus32Config(key);
        if (m32Config && m32Config.name === normalizedName) {
          return m32Config.isMemory;
        }
      }
    }
  }
  
  // Check mix markers
  for (var key in mixMarkers) {
    if (mixMarkers.hasOwnProperty(key)) {
      if (mixMarkers[key].enabled && mixMarkers[key].name === normalizedName) {
        return mixMarkers[key].isMemory;
      }
    }
  }
  
  return false;
}



/**
 * Get expected color for standardized cue name from CONFIG
 * @param {string} normalizedName - Standardized cue name
 * @returns {string|null} Expected color or null
 */
function getExpectedColor(normalizedName) {
  // Check all cue types
  for (var key in cueTypes) {
    if (cueTypes.hasOwnProperty(key)) {
      var cueConfig = getCueTypeConfig(key);
      if (cueConfig && cueConfig.name === normalizedName) {
        return cueConfig.color;
      }
    }
  }
  
  // Check minus32 variants
  if (minus32Enabled) {
    for (var key in cueTypes) {
      if (cueTypes.hasOwnProperty(key)) {
        var m32Config = getMinus32Config(key);
        if (m32Config && m32Config.name === normalizedName) {
          return m32Config.color;
        }
      }
    }
  }
  
  // Check mix markers
  for (var key in mixMarkers) {
    if (mixMarkers.hasOwnProperty(key)) {
      if (mixMarkers[key].enabled && mixMarkers[key].name === normalizedName) {
        return mixMarkers[key].color;
      }
    }
  }
  
  return null;
}



function getCleanMixMarkerName(name) {
  var n = normalize(name)
  var baseName = n.split("(")[0].trim()
  return stripMemoryFormat(baseName)
}

function matchesMixMarker(name, markerConfig) {
  if (!markerConfig || !markerConfig.enabled) {
    return false
  }

  var cleanName = getCleanMixMarkerName(name)
  var canonical = normalize(markerConfig.name)

  if (cleanName === canonical) {
    return true
  }

  if (markerConfig.aliases && markerConfig.aliases.length > 0) {
    for (var i = 0; i < markerConfig.aliases.length; i++) {
      if (cleanName === normalize(markerConfig.aliases[i])) {
        return true
      }
    }
  }

  return false
}

function enforceMixMarker(cue, markerConfig, markerLabel, changes, ref) {
  if (!cue || !markerConfig || !markerConfig.enabled) {
    return false
  }

  var didChange = false
  var refLabel = (ref !== undefined && ref !== null) ? ref : "?"

  // Hot-only (never memory cue or memory loop)
  if (isMemoryCue(cue)) {
    clearMemoryCue(cue)
    didChange = true
    if (changes) {
      changes.push(markerLabel + " [" + refLabel + "]: changed to hot")
    }
  }

  // Canonical name
  var desiredName = markerConfig.name
  if ((cue.name || "") !== desiredName) {
    var oldName = cue.name || "(empty)"
    cue.name = desiredName
    didChange = true
    if (changes) {
      changes.push(markerLabel + " [" + refLabel + "]: name \"" + oldName + "\" -> \"" + desiredName + "\"")
    }
  }

  // Enforced color (HOT palette), even if this cue is a loop
  var desiredColor = normalizeToCompatibleColor(markerConfig.color, false).compatibleColor
  if (cue.color !== desiredColor) {
    var oldColor = cue.color || "(no color)"
    cue.color = desiredColor
    didChange = true
    if (changes) {
      changes.push(markerLabel + " [" + refLabel + "]: color \"" + oldColor + "\" -> \"" + desiredColor + "\"")
    }
  }

  return didChange
}

function matchesMixIn(name) {
  return matchesMixMarker(name, mixMarkers.IN)
}

function matchesMixOut(name) {
  return matchesMixMarker(name, mixMarkers.OUT)
}




// ============================================================================
// CUSTOM TAG MANAGEMENT
// ============================================================================



/**
 * Find custom tag by label and category
 * @param {string} tagLabel - Tag label to find
 * @param {string} categoryLabel - Category label to find
 * @returns {Object|null} Tag object or null if not found
 */
function findCustomTag(tagLabel, categoryLabel) {
  if (!_vars.customTagCategories || !_vars.customTags) {
    return null;
  }
  
  var lexiconCategory = null;
  for (var i = 0; i < _vars.customTagCategories.length; i++) {
    var category = _vars.customTagCategories[i];
    if (category && category.label === categoryLabel) {  // NULL GUARD #7
      lexiconCategory = category;
    }
  }
  
  if (!lexiconCategory) {
    _helpers.Log("ERROR: Could not find custom tag category '" + categoryLabel + "'");
    return null;
  }
  
  for (var j = 0; j < _vars.customTags.length; j++) {
    var tag = _vars.customTags[j];
    if (tag && tag.label === tagLabel && tag.categoryId === lexiconCategory.id) {  // NULL GUARD #7
      return tag;
    }
  }
  
  _helpers.Log("ERROR: Could not find custom tag '" + tagLabel + "' in category '" + categoryLabel + "'");
  return null;
}





/**
 * Set custom tag on track, replacing any previous status tag
 * Uses configurable tag labels from { categoryName: customTagCategory, complete: customTagComplete, partial: customTagPartial, error: customTagError }
 * @param {Object} track - Track object
 * @param {string} tagType - Tag type: "complete", "partial", or "error"
 */
function setTrackCustomTag(track, tagType) {
  if (!_vars.customTagCategories || !_vars.customTags) {
    _helpers.Log("WARNING: Custom tags not available. Skipping tag assignment.");
    return;
  }
  
  if (!track.tags) track.tags = [];
  
  var categoryName = customTagCategory;
  var lexiconCategory = null;
  for (var i = 0; i < _vars.customTagCategories.length; i++) {
    if (_vars.customTagCategories[i].label === categoryName) {
      lexiconCategory = _vars.customTagCategories[i];
      i = _vars.customTagCategories.length;
    }
  }
  
  if (!lexiconCategory) {
    _helpers.Log("ERROR: Could not find custom tag category '" + categoryName + "'");
    return;
  }
  
  // Get all status tag labels from CONFIG
  var statusTagLabels = [
    customTagComplete,
    customTagPartial,
    customTagError
  ];
  
  var tagsToRemove = []
for (var i = 0; i < _vars.customTags.length; i++) {
  var tag = _vars.customTags[i]

  if (tag && tag.categoryId === lexiconCategory.id) {
    var matchesStatus = false

    for (var j = 0; j < statusTagLabels.length; j++) {
      if (tag.label === statusTagLabels[j]) {
        matchesStatus = true
      }
    }

    if (matchesStatus) {
      tagsToRemove.push(tag.id)
    }
  }
}

  
  var filteredTags = [];
  for (var i = 0; i < track.tags.length; i++) {
    var shouldKeep = true;
    for (var j = 0; j < tagsToRemove.length; j++) {
      if (track.tags[i] === tagsToRemove[j]) {
        shouldKeep = false;
      }
    }
    if (shouldKeep) {
      filteredTags.push(track.tags[i]);
    }
  }
  
  track.tags = filteredTags;
  
  // Get the appropriate tag label based on type
  var tagLabel = ""
if (tagType === "complete") {
  tagLabel = customTagComplete
} else if (tagType === "partial") {
  tagLabel = customTagPartial
} else if (tagType === "error") {
  tagLabel = customTagError
}
  
  var targetTag = findCustomTag(tagLabel, categoryName);
  if (targetTag) {
    track.tags.push(targetTag.id);
    _helpers.Log("Set custom tag: " + tagLabel);
  }
}



// ============================================================================
// TEMPLATE EVALUATION
// ============================================================================
/**
 * Evaluate track completeness against template
 * Only checks enabled cue types
 * Uses configurable threshold from templatePartialThreshold
 * @param {Array} cues - Array of cuepoint objects
 * @returns {Object} Evaluation results
 */

function expectedColor(expectedColorCfg) {
    if (!expectedColorCfg) {
      return null
    }
    return normalizeToCompatibleColor(expectedColorCfg.color, expectedColorCfg.isMemory).compatibleColor
}
  
function evaluateTrackCompleteness(cues) {
  if (!cues) {
    cues = []
  }


  var introConfig = getCueTypeConfig("INTRO")
  var d1Config = getCueTypeConfig("DROP1")
  var d2Config = getCueTypeConfig("DROP2")
  var brkdConfig = getCueTypeConfig("BREAKDOWN")
  var endConfig = getCueTypeConfig("END")
  var emrgConfig = getCueTypeConfig("EMERGENCY")
  var hotEmrgConfig = getCueTypeConfig("HOT_EMERGENCY")

  var d1m32 = getMinus32Config("DROP1")
  var d2m32 = getMinus32Config("DROP2")
  var brkdm32 = getMinus32Config("BREAKDOWN")
  var endm32 = getMinus32Config("END")

  var mixInConfig = null
  var mixOutConfig = null
  if (mixMarkers && mixMarkers.IN) {
    mixInConfig = mixMarkers.IN
  }
  if (mixMarkers && mixMarkers.OUT) {
    mixOutConfig = mixMarkers.OUT
  }

  var expectedMixInColor = null
  var expectedMixOutColor = null
  if (mixInConfig && mixInConfig.enabled) {
    expectedMixInColor = normalizeToCompatibleColor(mixInConfig.color, false).compatibleColor
  }
  if (mixOutConfig && mixOutConfig.enabled) {
    expectedMixOutColor = normalizeToCompatibleColor(mixOutConfig.color, false).compatibleColor
  }

  var required = {
    intro: false,
    d1: false,
    d132: false,
    brkd: false,
    brkd32: false,
    d2: false,
    d232: false,
    end: false,
    end32: false,
    hotEmrgLoop: false,
    emrgLoop: false,
    mixIn: false,
    mixOut: false
  }

  var colorCorrect = {
    intro: false,
    d1: false,
    d132: false,
    brkd: false,
    brkd32: false,
    d2: false,
    d232: false,
    end: false,
    end32: false,
    hotEmrgLoop: false,
    emrgLoop: false,
    mixIn: false,
    mixOut: false
  }

  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i]

    if (cue) {
      var name = cue.name || ""

      // MIX markers (only if required=true)
      if (mixInConfig && mixInConfig.enabled && mixInConfig.required) {
        if (cue.position === mixInConfig.reservedPosition && matchesMixIn(name) && !isMemoryCue(cue)) {
          required.mixIn = true
          colorCorrect.mixIn = (cue.color === expectedMixInColor)
        }
      }

      if (mixOutConfig && mixOutConfig.enabled && mixOutConfig.required) {
        if (cue.position === mixOutConfig.reservedPosition && matchesMixOut(name) && !isMemoryCue(cue)) {
          required.mixOut = true
          colorCorrect.mixOut = (cue.color === expectedMixOutColor)
        }
      }

      // Named cues
      if (introConfig && name === introConfig.name) {
        required.intro = true
        colorCorrect.intro = (cue.color === expectedColor(introConfig) && isMemoryCue(cue) === introConfig.isMemory)
      } else if (d1Config && name === d1Config.name) {
        required.d1 = true
        colorCorrect.d1 = (cue.color === expectedColor(d1Config) && isMemoryCue(cue) === d1Config.isMemory)
      } else if (d1m32 && name === d1m32.name) {
        required.d132 = true
        colorCorrect.d132 = (cue.color === expectedColor(d1m32) && isMemoryCue(cue) === d1m32.isMemory)
      } else if (brkdConfig && name === brkdConfig.name) {
        required.brkd = true
        colorCorrect.brkd = (cue.color === expectedColor(brkdConfig) && isMemoryCue(cue) === brkdConfig.isMemory)
      } else if (brkdm32 && name === brkdm32.name) {
        required.brkd32 = true
        colorCorrect.brkd32 = (cue.color === expectedColor(brkdm32) && isMemoryCue(cue) === brkdm32.isMemory)
      } else if (d2Config && name === d2Config.name) {
        required.d2 = true
        colorCorrect.d2 = (cue.color === expectedColor(d2Config) && isMemoryCue(cue) === d2Config.isMemory)
      } else if (d2m32 && name === d2m32.name) {
        required.d232 = true
        colorCorrect.d232 = (cue.color === expectedColor(d2m32) && isMemoryCue(cue) === d2m32.isMemory)
      } else if (endConfig && name === endConfig.name) {
        required.end = true
        colorCorrect.end = (cue.color === expectedColor(endConfig) && isMemoryCue(cue) === endConfig.isMemory)
      } else if (endm32 && name === endm32.name) {
        required.end32 = true
        colorCorrect.end32 = (cue.color === expectedColor(endm32) && isMemoryCue(cue) === endm32.isMemory)
      }

      // Loops (position + fuzzy name)
      if (hotEmrgConfig && isLoop(cue) && cue.position === hotEmrgConfig.reservedPosition) {
        var nHot = normalize(name)
        var normalizedHotEmrg = normalize(hotEmrgConfig.name)

        if (nHot === normalizedHotEmrg || nHot.indexOf("hot emrg") !== -1 || nHot.indexOf("emrg") !== -1) {
          required.hotEmrgLoop = true
          colorCorrect.hotEmrgLoop = (cue.color === expectedColor(hotEmrgConfig) && isMemoryCue(cue) === hotEmrgConfig.isMemory)
        }
      }

      if (emrgConfig && isLoop(cue) && cue.position === emrgConfig.reservedPosition) {
        var nEmrg = normalize(name)
        var normalizedEmrg = normalize(emrgConfig.name)

        if (nEmrg === normalizedEmrg || nEmrg.indexOf("emrg") !== -1 || nEmrg.indexOf("emergency") !== -1) {
          required.emrgLoop = true
          colorCorrect.emrgLoop = (cue.color === expectedColor(emrgConfig) && isMemoryCue(cue) === emrgConfig.isMemory)
        }
      }
    }
  }

  // Count enabled requirements
  var requiredCount = 0
  if (introConfig) { requiredCount += 1 }
  if (d1Config) { requiredCount += 1 }
  if (d1m32) { requiredCount += 1 }
  if (brkdConfig) { requiredCount += 1 }
  if (brkdm32) { requiredCount += 1 }
  if (d2Config) { requiredCount += 1 }
  if (d2m32) { requiredCount += 1 }
  if (endConfig) { requiredCount += 1 }
  if (endm32) { requiredCount += 1 }
  if (hotEmrgConfig) { requiredCount += 1 }
  if (emrgConfig) { requiredCount += 1 }
  if (mixInConfig && mixInConfig.enabled && mixInConfig.required) { requiredCount += 1 }
  if (mixOutConfig && mixOutConfig.enabled && mixOutConfig.required) { requiredCount += 1 }

  // Count present
  var presentCount = 0
  if (introConfig && required.intro) { presentCount += 1 }
  if (d1Config && required.d1) { presentCount += 1 }
  if (d1m32 && required.d132) { presentCount += 1 }
  if (brkdConfig && required.brkd) { presentCount += 1 }
  if (brkdm32 && required.brkd32) { presentCount += 1 }
  if (d2Config && required.d2) { presentCount += 1 }
  if (d2m32 && required.d232) { presentCount += 1 }
  if (endConfig && required.end) { presentCount += 1 }
  if (endm32 && required.end32) { presentCount += 1 }
  if (hotEmrgConfig && required.hotEmrgLoop) { presentCount += 1 }
  if (emrgConfig && required.emrgLoop) { presentCount += 1 }
  if (mixInConfig && mixInConfig.enabled && mixInConfig.required && required.mixIn) { presentCount += 1 }
  if (mixOutConfig && mixOutConfig.enabled && mixOutConfig.required && required.mixOut) { presentCount += 1 }

  // Count color-correct
  var colorCorrectCount = 0
  if (introConfig && colorCorrect.intro) { colorCorrectCount += 1 }
  if (d1Config && colorCorrect.d1) { colorCorrectCount += 1 }
  if (d1m32 && colorCorrect.d132) { colorCorrectCount += 1 }
  if (brkdConfig && colorCorrect.brkd) { colorCorrectCount += 1 }
  if (brkdm32 && colorCorrect.brkd32) { colorCorrectCount += 1 }
  if (d2Config && colorCorrect.d2) { colorCorrectCount += 1 }
  if (d2m32 && colorCorrect.d232) { colorCorrectCount += 1 }
  if (endConfig && colorCorrect.end) { colorCorrectCount += 1 }
  if (endm32 && colorCorrect.end32) { colorCorrectCount += 1 }
  if (hotEmrgConfig && colorCorrect.hotEmrgLoop) { colorCorrectCount += 1 }
  if (emrgConfig && colorCorrect.emrgLoop) { colorCorrectCount += 1 }
  if (mixInConfig && mixInConfig.enabled && mixInConfig.required && colorCorrect.mixIn) { colorCorrectCount += 1 }
  if (mixOutConfig && mixOutConfig.enabled && mixOutConfig.required && colorCorrect.mixOut) { colorCorrectCount += 1 }

  var allPresent = (requiredCount > 0) && (presentCount === requiredCount)
  var allColorsCorrect = (presentCount > 0) && (colorCorrectCount === presentCount)
  var mostPresent = (requiredCount > 0) && (presentCount >= (requiredCount * templatePartialThreshold))

  return {
    allPresent: allPresent,
    allColorsCorrect: allColorsCorrect,
    mostPresent: mostPresent,
    presentCount: presentCount,
    requiredCount: requiredCount,
    required: required,
    colorCorrect: colorCorrect,
    colorCorrectCount: colorCorrectCount
  }
}





// ============================================================================
// MAIN PROCESSING LOOP (FIX #6: Phase Dependencies Documented)
// ============================================================================


_helpers.Log("\n\n\n");  // prints three blank lines to the log file for readability to help indicate where processing starts
var headerSep = "################################################################################";
_helpers.Log(headerSep);
_helpers.Log("### SET REKORDBOX CUEPOINT TEMPLATE " + PLUGIN_VERSION +  " - START");
_helpers.Log(headerSep);

// ===== VALIDATE CONFIGURATION =====

// ============================================================================
// MAIN EXECUTION
// ============================================================================

// Load user configuration from _settings
loadUserConfig();

_helpers.Log("Validating CONFIG...");
if (!validateReservedPositions()) {
  _helpers.Log("❌ CONFIG validation failed. Fix errors above and try again.");
  return;
}

_helpers.Log("Processing " + _vars.tracksSelected.length + " track(s)...");



var tracksUpdated = 0;
var tracksSkipped = 0;

for (var trackIndex = 0; trackIndex < _vars.tracksSelected.length; trackIndex++) {
  var track = _vars.tracksSelected[trackIndex];
  var trackSep = "================================================================================";
  _helpers.Log(trackSep);
  _helpers.Log("PROCESSING TRACK: \"" + track.artist + " - " + track.title + "\"");
  _helpers.Log(trackSep);
  
  // Log full track diagnostic data BEFORE processing
  logFullTrackDiagnostic(track);
  
  // CRITICAL FIX: Deep copy cuepoints to prevent destructive changes on Phase 5 abort
  // All phases work on this copy, only committed at end if successful
  var originalCues = track.cuepoints || [];
  var cues = [];
  
  for (var i = 0; i < originalCues.length; i++) {
    var originalCue = originalCues[i];
    if (originalCue) {
      // Deep copy cue object
      var cueCopy = {
        id: originalCue.id,
        name: originalCue.name,
        type: originalCue.type,
        startTime: originalCue.startTime,
        endTime: originalCue.endTime,
        position: originalCue.position,
        color: originalCue.color,
        activeLoop: originalCue.activeLoop
      };
      
      // Deep copy data.rekordbox if exists
      if (originalCue.data) {
        cueCopy.data = {};
        if (originalCue.data.rekordbox) {
          cueCopy.data.rekordbox = {
            originalNum: originalCue.data.rekordbox.originalNum
          };
        }
      }
      
      cues.push(cueCopy);
    }
  }

  // GPT5.2 FIX 1: Build a non-destructive, null-free working list for safe iteration
  var cuesSanitized = []
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i]
    if (cue) {
      cuesSanitized.push(cue)
    }
  }

  var skipTrack = false;
  if (cues.length === 0) {
    _helpers.Log("No cuepoints, skipping.");
    setTrackCustomTag(track, "error");
    tracksSkipped++;
    skipTrack = true;
  }


  if (!skipTrack) {
    logDiagnostic(track, "INITIAL CUEPOINT STATE");
    var changes = [];
    var hadError = false;
  
  // ============================================================================
  // PHASE 1: LEGACY MEMORY FORMAT MIGRATION
  // ============================================================================
  _helpers.Log("--- PHASE 1: LEGACY MEMORY FORMAT MIGRATION ---");
  
  // ===== PHASE 1: VALIDATE FOR DUPLICATE CUES (FIX #2) =====
  var seenNames = {};
  var duplicates = [];
  var cueIndexMap = {};

  for (var i = 0; i < track.cuepoints.length; i++) {
    var cue = track.cuepoints[i];
    if (cue && cue.name) {
      var normalizedName = normalize(cue.name);

      if (!cueIndexMap[normalizedName]) {
        cueIndexMap[normalizedName] = [];
      }
      cueIndexMap[normalizedName].push(i);

      if (seenNames[normalizedName]) {
        if (duplicates.indexOf(normalizedName) === -1) {
          duplicates.push(normalizedName);
        }
      } else {
        seenNames[normalizedName] = true;
      }
    }
  }

  // Report duplicates with positions for user debugging
  if (duplicates.length > 0) {
    _helpers.Log("⚠️  WARNING: Duplicate cue names detected:");
    for (var i = 0; i < duplicates.length; i++) {
      var dupName = duplicates[i];
      var positions = cueIndexMap[dupName];
      var posStr = "";
      for (var j = 0; j < positions.length; j++) {
        posStr += "[" + positions[j] + "]";
        if (j < positions.length - 1) posStr += ", ";
      }
      _helpers.Log("  - \"" + dupName + "\" appears at positions: " + posStr);
    }
    _helpers.Log("  Recommendation: Rename cues to have unique names before processing.");
  }

  if (null) {
    _helpers.Log("Legacy format migration enabled");
    for (var i = 0; i < cues.length; i++) {
      var cue = cues[i];
      var oldName = cue.name || "";
      var legacyBase = extractLegacyFormat(oldName);
      
      if (legacyBase !== null) {
        cue.name = applyMemoryFormat(legacyBase);
        changes.push("Cue[" + i + "]: name \"" + oldName + "\" -> \"" + cue.name + "\"");
        _helpers.Log("Migrated legacy format: \"" + oldName + "\" -> \"" + cue.name + "\"");
        if (!isMemoryCue(cue)) {
          setMemoryCue(cue);
          changes.push("Cue[" + i + "]: set as memory cue");
        }
      }
    }
  } else {
    _helpers.Log("No legacy format defined - skipping migration");
  }
  
  // Rekordbox color normalization
  _helpers.Log("--- CDJ-COMPATIBLE COLOR NORMALIZATION ---");
  for (var i = 0; i < cues.length; i++) {
    if (cues[i]) {  // ← Add this guard
    normalizeColor(cues[i], i, changes);
    }
  }
  
  // ============================================================================
  // PHASE 2: BLANK DROP DETECTION
  // ============================================================================
  // --- PHASE 2: BLANK DROP DETECTION ---
_helpers.Log("--- PHASE 2: BLANK DROP DETECTION ---")
var blankDropProcessed = false

if (blankDropDetectionEnabled && cues.length >= 4 && !blankDropProcessed) {
  var hasFirst4 = cues[0] && cues[1] && cues[2] && cues[3]

  if (!hasFirst4) {
    _helpers.Log("Skipping blank drop detection - incomplete cue data in first 4 positions")
  } else {
    var name0 = cues[0].name || ""
    var name1 = cues[1].name || ""
    var name2 = cues[2].name || ""
    var name3 = cues[3].name || ""

    var allBlank = (name0 === "" && name1 === "" && name2 === "" && name3 === "")
    var allCueN = (name0 === "Cue 1" && name1 === "Cue 2" && name2 === "Cue 3" && name3 === "Cue 4")

    if (!(allBlank || allCueN)) {
      _helpers.Log("No blank-drop placeholders in first four cues - skipping PHASE 2 for this track")
    } else {
      var c0 = cues[0].color || ""
      var c1 = cues[1].color || ""
      var c2 = cues[2].color || ""
      var c3 = cues[3].color || ""

      var pattern = blankDropColorPattern || []
      var patternMatch = false

      if (pattern.length >= 4) {
        patternMatch =
          colorMatchesAny(c0, pattern[0]) &&
          colorMatchesAny(c1, pattern[1]) &&
          colorMatchesAny(c2, pattern[2]) &&
          colorMatchesAny(c3, pattern[3])
      }

      if (c0 && c1 && c2 && c3 && patternMatch) {
        _helpers.Log("Blank drop pattern detected.")

        var d1Config = getCueTypeConfig("DROP1")
        var d2Config = getCueTypeConfig("DROP2")
        var d1m32 = getMinus32Config("DROP1")
        var d2m32 = getMinus32Config("DROP2")

        if (d1m32) {
          cues[0].name = d1m32.name
          var map0 = normalizeToCompatibleColor(d1m32.color, d1m32.isMemory)
          cues[0].color = map0.compatibleColor
          if (d1m32.isMemory) { setMemoryCue(cues[0]) } else { clearMemoryCue(cues[0]) }
          changes.push("Cue[0] " + cues[0].name + " converted (" + cues[0].color + ", " + (d1m32.isMemory ? "memory" : "hot") + ")")
        }

        if (d1Config) {
          cues[1].name = d1Config.name
          var map1 = normalizeToCompatibleColor(d1Config.color, d1Config.isMemory)
          cues[1].color = map1.compatibleColor
          if (d1Config.isMemory) { setMemoryCue(cues[1]) } else { clearMemoryCue(cues[1]) }
          changes.push("Cue[1] " + cues[1].name + " converted (" + cues[1].color + ", " + (d1Config.isMemory ? "memory" : "hot") + ")")
        }

        if (d2m32) {
          cues[2].name = d2m32.name
          var map2 = normalizeToCompatibleColor(d2m32.color, d2m32.isMemory)
          cues[2].color = map2.compatibleColor
          if (d2m32.isMemory) { setMemoryCue(cues[2]) } else { clearMemoryCue(cues[2]) }
          changes.push("Cue[2] " + cues[2].name + " converted (" + cues[2].color + ", " + (d2m32.isMemory ? "memory" : "hot") + ")")
        }

        if (d2Config) {
          cues[3].name = d2Config.name
          var map3 = normalizeToCompatibleColor(d2Config.color, d2Config.isMemory)
          cues[3].color = map3.compatibleColor
          if (d2Config.isMemory) { setMemoryCue(cues[3]) } else { clearMemoryCue(cues[3]) }
          changes.push("Cue[3] " + cues[3].name + " converted (" + cues[3].color + ", " + (d2Config.isMemory ? "memory" : "hot") + ")")
        }

        blankDropProcessed = true
      } else {
        _helpers.Log("Colors don't match configured pattern - skipping PHASE 2 conversion")
      }
    }
  }
} else {
  if (!blankDropDetectionEnabled) {
    _helpers.Log("Blank drop detection disabled in CONFIG.")
  }
}

  
// ============================================================================
// PHASE 3: NAME/COLOR NORMALIZATION
// ============================================================================
_helpers.Log("--- PHASE 3 NAME/COLOR NORMALIZATION ---");
// Memory format config logging
var memOp;
var memOpLen;
if (memoryFormatMode === "wrapper") {
  memOp = memoryFormatWrapStart + " ... " + memoryFormatWrapEnd;
  memOpLen = memoryFormatWrapStart.length + memoryFormatWrapEnd.length;
} else if (memoryFormatMode === "suffix") {
  memOp = memoryFormatSuffix;
  memOpLen = memoryFormatSuffix.length;
} else {
  memOp = memoryFormatPrefix;
  memOpLen = memoryFormatPrefix.length;
}
_helpers.Log("Memory format config: mode= " + memoryFormatMode + ", operator= " + memOp + ", len= " + memOpLen);

// Legacy/convert memory logging
var legacyOp;
var legacyOpLen;
if (legacyMemoryFormatMode === "wrapper") {
  legacyOp = legacyMemoryFormatWrapStart + " ... " + legacyMemoryFormatWrapEnd;
  legacyOpLen = legacyMemoryFormatWrapStart.length + legacyMemoryFormatWrapEnd.length;
} else if (legacyMemoryFormatMode === "suffix") {
  legacyOp = legacyMemoryFormatSuffix;
  legacyOpLen = legacyMemoryFormatSuffix.length;
} else {
  legacyOp = legacyMemoryFormatPrefix;
  legacyOpLen = legacyMemoryFormatPrefix.length;
}
_helpers.Log("Legacy/convert memory: enabled= " + legacyMemoryFormatEnabled + ", mode= " + legacyMemoryFormatMode + ", operator= " + legacyOp + ", len= " + legacyOpLen);



for (var i = 0; i < cues.length; i++) {
  var cue = cues[i];

  if (!cue) {
    _helpers.Log("Skipping invalid cue at position " + i);
  } else {
    var name = cue.name || "";

    if (!isLoop(cue)) {
      var normalizedName = getNormalizedCueName(name);
      var targetName = normalizedName !== null ? normalizedName : name;

      // Determine if cue should be memory based on current format, but also check cue name for memory format label (prefix/suffix/wrapper)
      var shouldBeMemory = hasMemoryFormat(cue.name) || (extractLegacyFormat(cue.name) !== null) || shouldBeMemoryCue(targetName);
      
      // If legacy format detected and not a template cue, update targetName to current format
      var legacyBase = extractLegacyFormat(cue.name);
      if (legacyBase !== null && shouldBeMemory && normalizedName === null) {
        targetName = applyMemoryFormat(legacyBase);
      }

      // Only compute a target color if config provides one
      var targetColor = cue.color || "";
      var targetLexiconColor = getExpectedColor(normalizedName);

      if (targetLexiconColor) {
        var targetRekordboxColorMap = normalizeToCompatibleColor(targetLexiconColor, shouldBeMemory);
        targetColor = targetRekordboxColorMap.compatibleColor;
      }

      var needsUpdate = false;
      _helpers.Log("Cue[" + i + "] " + cue.name + " - shouldBeMemory: " + shouldBeMemory + ", isMemory: " + isMemoryCue(cue) + ", needsUpdate: " + needsUpdate)
      if (cue.name !== targetName) { needsUpdate = true; }
      if (cue.color !== targetColor) { needsUpdate = true; }
      if (isMemoryCue(cue) !== shouldBeMemory) { needsUpdate = true; }

      if (needsUpdate) {
        var oldName = cue.name || "";
        var oldColor = cue.color || "";
        var changeDetails = [];

        if (cue.name !== targetName) {
          cue.name = targetName;
          changeDetails.push("name " + oldName + " -> " + targetName);
        }

        if (cue.color !== targetColor) {
          cue.color = targetColor;
          changeDetails.push("color " + oldColor + " -> " + targetColor);
        }

        if (shouldBeMemory && !isMemoryCue(cue)) {
          setMemoryCue(cue);
          changeDetails.push("changed to memory cue");
          _helpers.Log("  ⚠️  Cue[" + i + "] \"" + cue.name + "\" converted to memory cue (has memory format)");
        } else if (!shouldBeMemory && isMemoryCue(cue)) {
          clearMemoryCue(cue);
          changeDetails.push("changed to hot cue");
          _helpers.Log("  ⚠️  Cue[" + i + "] \"" + cue.name + "\" converted to hot cue (missing memory format)");
        }

        var changeLog = "Cue[" + i + "] " + (cue.name || "(unnamed)") + ": " + changeDetails.join(", ");
        changes.push(changeLog);
        _helpers.Log("Updated: " + changeLog);
      }
    }
  }
}



  // ============================================================================
  // PHASE 4: LOOP HANDLING & ACTIVE LOOP MANAGEMENT
  // ============================================================================
  _helpers.Log("--- PHASE 4: LOOP HANDLING & ACTIVE LOOP MANAGEMENT ---")
  
  var existingActiveMemoryLoop = null
  var emrgLoop = null
  
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i]
    if (isLoop(cue)) {
      var n = normalize(cue.name || "")
      var isEmrg = isEmergencyCue(n)  // ✅ NULL GUARD #1: safe EMRG detection
      
      if (isEmrg) {
        emrgLoop = cue
      }
      
      if (isMemoryCue(cue) && cue.activeLoop === true && !isEmrg) {
        existingActiveMemoryLoop = cue
        _helpers.Log("Found existing active memory loop: \"" + cue.name + "\" at position " + cue.position)
      }
    }
  }
  
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i]
    
    if (isLoop(cue)) {
      var hadName = (cue.name || "") !== ""
      var isMixIn = matchesMixIn(cue.name)
      var isMixOut = matchesMixOut(cue.name)

      if (isMixIn) {
        enforceMixMarker(cue, mixMarkers.IN, "MIX IN", changes, i)
        hadName = true
      } else if (isMixOut) {
        enforceMixMarker(cue, mixMarkers.OUT, "MIX OUT", changes, i)
        hadName = true
      } else {
        var genericColorMap = normalizeToCompatibleColor(genericLoopColor, isMemoryCue(cue))

        if (cue.color !== genericColorMap.compatibleColor) {
          cue.color = genericColorMap.compatibleColor
          changes.push("Loop[" + i + "] \"" + cue.name + "\": color -> " + genericColorMap.compatibleColor)
        }
      }
      
      if (!hadName) {
        if (cue.position < 8) {
          cue.name = "Loop"
          changes.push("Loop[" + i + "] \"Loop\": named (hot)")
        } else {
          cue.name = applyMemoryFormat("Loop")
          setMemoryCue(cue)
          changes.push("Loop[" + i + "] \"" + cue.name + "\": named (memory)")
        }
      } else {
          var oldLoopName = cue.name
          var legacyBase = extractLegacyFormat(oldLoopName)
          if (legacyBase !== null) {
            cue.name = applyMemoryFormat(legacyBase)
            changes.push("Loop[" + i + "]: name \"" + oldLoopName + "\" -> \"" + cue.name + "\"")
          }
          if (hasMemoryFormat(cue.name) && !isMemoryCue(cue)) {
            setMemoryCue(cue)
            changes.push("Loop[" + i + "]: set as memory cue")
          }
          
          // Check if this is an EMRG loop and update name if config has changed
          var n = normalize(cue.name);
          var isEmrg = isEmergencyCue(n);
          var nameUpdated = false;

          if (isEmrg && isMemoryCue(cue)) {
            var emrgConfig = getCueTypeConfig("EMERGENCY");
            if (emrgConfig && cue.name !== emrgConfig.name) {
              var oldName = cue.name;
              cue.name = emrgConfig.name;
              changes.push("Loop[" + i + "] name: " + oldName + " -> " + cue.name);
              _helpers.Log("Loop[" + i + "] EMRG name updated to match config: " + oldName + " -> " + cue.name);
              nameUpdated = true;
            }
          }
          
          // Only log "keeping name" if we didn't update it above
          if (!nameUpdated) {
            _helpers.Log("Loop[" + i + "] \"" + cue.name + "\": keeping name");
          }
        }


      var n = normalize(cue.name || "")
      var isEmrg = isEmergencyCue(n)  // ✅ NULL GUARD #1: safe EMRG detection
      
      if (isEmrg && isMemoryCue(cue)) {
        var emrgConfig = getCueTypeConfig("EMERGENCY")
        if (emrgConfig) {
          var emrgColorMap = normalizeToCompatibleColor(emrgConfig.color, true)
          cue.color = emrgColorMap.compatibleColor
        }
        
        if (existingActiveMemoryLoop !== null && existingActiveMemoryLoop !== cue) {
          _helpers.Log("EMRG loop found but another memory loop (\"" + existingActiveMemoryLoop.name + "\") is already active - leaving EMRG inactive")
        } else if (cue.activeLoop !== true) {
          cue.activeLoop = true
          changes.push("Loop[" + i + "] EMRG: set as active loop")
          _helpers.Log("EMRG loop activated")
        } else {
          _helpers.Log("EMRG loop already active")
        }
      }
    }
  }

  
  // ============================================================================
  // PHASE 5: POSITION SORTING & NORMALIZATION (FIX #6: Documented)
  // ============================================================================
  // PRODUCES: Sorted cuepoints with correct positions/types
  // CONSUMED BY: Phase 6 (Template Evaluation) - MUST complete first
  
  _helpers.Log("--- PHASE 5: POSITION SORTING ---")

var mixInCue = null
var mixOutCue = null
var d1Cue = null
var d2Cue = null

// Pull configs once (avoid re-fetching inside the loop)
var d1Config = getCueTypeConfig("DROP1")
var d2Config = getCueTypeConfig("DROP2")

for (var i = 0; i < cues.length; i++) {
  var cue = cues[i]

  // IMPORTANT: cues can be null in Lexicon arrays, so guard before reading properties
  if (cue) {
    var cueName = cue.name || ""

    if (matchesMixIn(cueName)) {
      mixInCue = cue
    } else if (matchesMixOut(cueName)) {
      mixOutCue = cue
    } else {
      // Detect D1/D2 hot cues by their configured standardized names
      if (d1Config && cueName === d1Config.name) {
        d1Cue = cue
      } else if (d2Config && cueName === d2Config.name) {
        d2Cue = cue
      }
    }
  }
}

  
    // FIX #1: MIX markers are HOT-only (never memory) and may be cue OR loop.
  // Enforce canonical name + configured color for both cues and loops.
  if (mixInCue !== null && mixMarkers.IN.enabled) {
    enforceMixMarker(mixInCue, mixMarkers.IN, "MIX IN", changes, mixInCue.position)
    _helpers.Log("  ✅ MIX IN [0] enforced: \"" + mixMarkers.IN.name + "\" → " + mixInCue.color)
  }

  if (mixOutCue !== null && mixMarkers.OUT.enabled) {
    enforceMixMarker(mixOutCue, mixMarkers.OUT, "MIX OUT", changes, mixOutCue.position)
    _helpers.Log("  ✅ MIX OUT [1] enforced: \"" + mixMarkers.OUT.name + "\" → " + mixOutCue.color)
  }


  
  // Build hot/memory working sets (safe against nulls)
  var hotCues = []
  var memoryCues = []

  for (var i = 0; i < cuesSanitized.length; i++) {
    var cue = cuesSanitized[i]

    if (isMemoryCue(cue)) {
      memoryCues.push(cue)
    } else {
      hotCues.push(cue)
    }
  }
  
  _helpers.Log("Found " + hotCues.length + " hot, " + memoryCues.length + " memory");

    // v2.0.8: Warn if non-template hot cues are using reserved hot slots (0–7), non-destructive.
  var reservedHotConflicts = []
  var hotRangeStart = 0
  var hotRangeEnd = 7

  for (var i = 0; i < hotCues.length; i++) {
    var hc = hotCues[i]
    var shouldCheck = true

    if (!hc) {
      shouldCheck = false
    }

    if (shouldCheck && (hc.position === undefined || hc.position < hotRangeStart || hc.position > hotRangeEnd)) {
      shouldCheck = false
    }

    // Treat any enabled hot cue with a reservedPosition in 0–7 as a template cue
    var isTemplate = false
    var name = shouldCheck ? (hc.name || "") : ""

    if (shouldCheck) {
      for (var key in cueTypes) {
        if (cueTypes.hasOwnProperty(key)) {
          var ct = cueTypes[key]
          if (
            ct &&
            ct.enabled &&
            ct.isMemory === false &&
            ct.reservedPosition !== undefined &&
            ct.reservedPosition >= hotRangeStart &&
            ct.reservedPosition <= hotRangeEnd &&
            ct.name &&
            name === ct.name
          ) {
            isTemplate = true
          }
        }
      }

      // Mix markers are always hot-only template markers
      if (mixMarkers && mixMarkers.IN && mixMarkers.IN.enabled && mixMarkers.IN.name) {
        if (name === mixMarkers.IN.name) {
          isTemplate = true
        }
      }
      if (mixMarkers && mixMarkers.OUT && mixMarkers.OUT.enabled && mixMarkers.OUT.name) {
        if (name === mixMarkers.OUT.name) {
          isTemplate = true
        }
      }

      // Allow HOT EMRG alias even if CONFIG name differs slightly
      if (!isTemplate && cueTypes && cueTypes.HOT_EMERGENCY && cueTypes.HOT_EMERGENCY.enabled) {
        if (name === "HOT EMRG") {
          isTemplate = true
        }
      }

      if (isTemplate) {
        shouldCheck = false
      }
    }

    if (shouldCheck) {
      reservedHotConflicts.push({
        position: hc.position,
        name: name || "(unnamed)"
      })
    }
  }

  if (reservedHotConflicts.length > 0) {
    _helpers.Log("")
    _helpers.Log("⚠️  RESERVED HOT POSITIONS IN USE:")
    _helpers.Log("The following hot cues are using reserved hot slots (0-7):")
    for (var j = 0; j < reservedHotConflicts.length; j++) {
      _helpers.Log(
        "  • Position [" +
          reservedHotConflicts[j].position +
          ']: "' +
          reservedHotConflicts[j].name +
          '" (reserved hot slot)'
      )
    }
    _helpers.Log("Note: Cues are preserved (non-destructive).")
    _helpers.Log("")
  }

  
  // BUILD HOT CUES ARRAY [0-7]
  var sortedHotCues = [null, null, null, null, null, null, null, null];
  var usedHotCues = [];
  var emrgMemoryLoop = null;
  
  var mixInConfig = mixMarkers.IN;
  var mixOutConfig = mixMarkers.OUT;
  var d1Config = getCueTypeConfig("DROP1");
  var d2Config = getCueTypeConfig("DROP2");
  var hotEmrgConfig = getCueTypeConfig("HOT_EMERGENCY");
  
  if (mixInCue !== null && !isMemoryCue(mixInCue) && mixInConfig.enabled) {
    sortedHotCues[mixInConfig.reservedPosition] = mixInCue;
    usedHotCues.push(mixInCue);
  }
  if (mixOutCue !== null && !isMemoryCue(mixOutCue) && mixOutConfig.enabled) {
    sortedHotCues[mixOutConfig.reservedPosition] = mixOutCue;
    usedHotCues.push(mixOutCue);
  }
  if (d1Cue !== null && !isMemoryCue(d1Cue) && d1Config) {
    sortedHotCues[d1Config.reservedPosition] = d1Cue;
    usedHotCues.push(d1Cue);
  }
  if (d2Cue !== null && !isMemoryCue(d2Cue) && d2Config) {
    sortedHotCues[d2Config.reservedPosition] = d2Cue;
    usedHotCues.push(d2Cue);
  }
  
    // Find EMRG memory loop
    var emrgConfig = getCueTypeConfig("EMERGENCY");
    var emrgFound = false;
    if (emrgConfig) {
      for (var i = 0; i < memoryCues.length && !emrgFound; i++) {
        var cue = memoryCues[i];
        if (cue !== null) {  // ✅ NULL GUARD #2: guard against null before processing
          var cueName = normalize(cue.name || "");
          var isEmrg = isEmergencyCue(cueName);  // ✅ NULL GUARD #2: safe EMRG detection
          
          if (isEmrg && isLoop(cue)) {
            emrgMemoryLoop = cue;
            _helpers.Log("Found EMRG memory loop for HOT EMRG mirror: \"" + cue.name + "\" (start: " + cue.startTime + ", end: " + cue.endTime + ")");
            emrgFound = true;
          }
        }
      }
    }
  
  
  // --------------------------------------------------------------------------
  // BIDIRECTIONAL HOT EMRG ↔ EMRG MIRRORING
  // If EMRG exists → create/sync HOT EMRG
  // If HOT EMRG exists (but no EMRG) → create EMRG from HOT EMRG
  // Both should always exist at their respective reserved positions
  // --------------------------------------------------------------------------

  // Find or check existing HOT EMRG at [7]
  var existingHotEmrg = null;
  if (hotEmrgConfig) {
    for (var i = 0; i < hotCues.length; i++) {
      var cueName = normalize(hotCues[i].name);
      var normalizedHotEmrgName = normalize(hotEmrgConfig.name);
      
      if (isLoop(hotCues[i]) && !isMemoryCue(hotCues[i]) && 
          (cueName === normalizedHotEmrgName || 
          cueName.indexOf("hot") !== -1 && cueName.indexOf("emrg") !== -1)) {
            existingHotEmrg = hotCues[i];
            i = hotCues.length;  // ✅ Exit loop without break
          }
      } 
  }

  // SCENARIO 1: Both exist → Sync timings (EMRG is master)
  if (existingHotEmrg !== null && emrgMemoryLoop !== null) {
    if (existingHotEmrg.startTime !== emrgMemoryLoop.startTime || 
        existingHotEmrg.endTime !== emrgMemoryLoop.endTime) {
      existingHotEmrg.startTime = emrgMemoryLoop.startTime;
      existingHotEmrg.endTime = emrgMemoryLoop.endTime;
      changes.push("HotEmrg[7]: synced timings to match EMRG (start: " + 
                  emrgMemoryLoop.startTime + ", end: " + emrgMemoryLoop.endTime + ")");
      _helpers.Log("HOT EMRG timings updated to match EMRG master loop");
    } else {
      _helpers.Log("Found existing HOT EMRG and EMRG - timings already match");
    }
    sortedHotCues[hotEmrgConfig.reservedPosition] = existingHotEmrg;
    usedHotCues.push(existingHotEmrg);
  }
  // SCENARIO 2: Only EMRG exists → Create HOT EMRG mirror
  else if (emrgMemoryLoop !== null && existingHotEmrg === null && hotEmrgConfig) {
    var hotEmrgColorMap = normalizeToCompatibleColor(hotEmrgConfig.color, false);
    var newHotEmrg = {
      name: hotEmrgConfig.name,
      position: hotEmrgConfig.reservedPosition,
      startTime: emrgMemoryLoop.startTime,
      endTime: emrgMemoryLoop.endTime,
      color: hotEmrgColorMap.compatibleColor,
      type: "5",
      data: { rekordbox: { originalNum: 0 } }
    };
    sortedHotCues[hotEmrgConfig.reservedPosition] = newHotEmrg;
    changes.push("HotEmrg[7]: created mirror loop (start: " + newHotEmrg.startTime + 
                ", end: " + newHotEmrg.endTime + ")");
    _helpers.Log("Created HOT EMRG at position [7] mirroring EMRG memory loop timings");
  }
  // SCENARIO 3: Only HOT EMRG exists → Create EMRG memory loop mirror
  else if (existingHotEmrg !== null && emrgMemoryLoop === null && emrgConfig) {
    var emrgColorMap = normalizeToCompatibleColor(emrgConfig.color, true);
    var newEmrgLoop = {
      name: emrgConfig.name,
      position: emrgConfig.reservedPosition,
      startTime: existingHotEmrg.startTime,
      endTime: existingHotEmrg.endTime,
      color: emrgColorMap.compatibleColor,
      type: "5",
      activeLoop: true,
      data: { rekordbox: { originalNum: -1 } }
    };
    emrgMemoryLoop = newEmrgLoop;
    memoryCues.push(newEmrgLoop);
    changes.push("Emrg[8]: created memory loop from HOT EMRG (start: " + 
                newEmrgLoop.startTime + ", end: " + newEmrgLoop.endTime + ")");
    _helpers.Log("Created EMRG memory loop at position [8] mirroring HOT EMRG timings");
    
    // Keep HOT EMRG in hot cues array
    sortedHotCues[hotEmrgConfig.reservedPosition] = existingHotEmrg;
    usedHotCues.push(existingHotEmrg);
  }
  // SCENARIO 4: Neither exists → Do nothing (user hasn't set emergency loop yet)
  else {
    _helpers.Log("No HOT EMRG or EMRG loops found - emergency loop not configured for this track");
  }

  
  var remainingHotCues = [];
  for (var i = 0; i < hotCues.length; i++) {
    if (hotCues[i] !== null) {
      var used = false;
      for (var j = 0; j < usedHotCues.length; j++) {
        if (hotCues[i] === usedHotCues[j]) used = true;
        }
    if (!used) remainingHotCues.push(hotCues[i]);
    }
  }
  
  // Build list of available slots
  var availableSlots = [];
  for (var i = 0; i < 8; i++) {
    if (sortedHotCues[i] === null) availableSlots.push(i);
  }
  
  if (remainingHotCues.length > availableSlots.length) {
    _helpers.Log("ERROR: Too many hot cues (" + hotCues.length + " found). Max available slots: " + availableSlots.length);
    setTrackCustomTag(track, "error");
    hadError = true;
    tracksSkipped++;
  } else {
    for (var i = 0; i < remainingHotCues.length; i++) {
      sortedHotCues[availableSlots[i]] = remainingHotCues[i];
    }
  }
  
  // BUILD MEMORY CUES ARRAY [8+]
  var emrgMemoryLoopForArray = null;
  var otherMemoryCues = [];

  for (var i = 0; i < memoryCues.length; i++) {
    var cue = memoryCues[i];
    if (cue !== null) {
      var cueName = normalize(cue.name || "");
      var isEmrg = isEmergencyCue(cueName);  // ✅ NULL GUARD #3: safe EMRG detection
      if (isEmrg && isLoop(cue)) {
        emrgMemoryLoopForArray = cue;
      } else {
        otherMemoryCues.push(cue);
      }
    }
  }
  
  // Sort other memory cues by startTime
  for (var i = 0; i < otherMemoryCues.length - 1; i++) {
    for (var j = 0; j < otherMemoryCues.length - 1 - i; j++) {
    if (otherMemoryCues[j] !== null && otherMemoryCues[j + 1] !== null && otherMemoryCues[j].startTime > otherMemoryCues[j + 1].startTime) {
      var temp = otherMemoryCues[j];
      otherMemoryCues[j] = otherMemoryCues[j + 1];
      otherMemoryCues[j + 1] = temp;
      }
    }
  }

  
  // BUILD FINAL CUEPOINTS ARRAY
  var newCuepoints = [];

  // Add hot cues [0-7]
  for (var i = 0; i < 8; i++) {
    if (sortedHotCues[i] !== null) {
      sortedHotCues[i].position = i;
      newCuepoints.push(sortedHotCues[i]);
    }
  }

  // Add memory cues 8+ - EMRG locked at 8 if present
  var nextMemoryPosition = 8;

  if (emrgMemoryLoopForArray !== null && emrgConfig) {
    emrgMemoryLoopForArray.position = emrgConfig.reservedPosition;
    newCuepoints.push(emrgMemoryLoopForArray);
    nextMemoryPosition = 9;  // Start other memory cues after EMRG
  }

  // Start other memory cues at next available position (8 if no EMRG, 9 if EMRG exists)
  for (var i = 0; i < otherMemoryCues.length; i++) {
    otherMemoryCues[i].position = nextMemoryPosition + i;
    newCuepoints.push(otherMemoryCues[i]);
  }


  // Guardrail: ensure no original cues are lost before overwriting track.cuepoints
var missingCues = []
for (var i = 0; i < cuesSanitized.length; i++) {
  var originalCue = cuesSanitized[i]
  var found = false

  for (var j = 0; j < newCuepoints.length; j++) {
    if (newCuepoints[j] === originalCue) {
      found = true
    }
  }

  if (!found) {
    missingCues.push(originalCue)
  }
}

if (missingCues.length > 0) {
  _helpers.Log("🔴 ERROR: Phase 5 would drop " + missingCues.length + " existing cue(s). Aborting track update.")

  // Detailed per-cue dump (null-safe)
  for (var k = 0; k < missingCues.length; k++) {
    var c = missingCues[k]

    var cName = "(no name)"
    var cStart = "(no startTime)"
    var cPos = "(no position)"
    var cType = "(no type)"
    var cIsMem = "(unknown memory)"
    var cIsLoop = "(unknown loop)"

    if (c) {
      if (c.name !== undefined && c.name !== null && c.name !== "") {
        cName = c.name
      }

      if (c.startTime !== undefined && c.startTime !== null) {
        cStart = c.startTime
      }

      if (c.position !== undefined && c.position !== null) {
        cPos = c.position
      }

      if (c.type !== undefined && c.type !== null) {
        cType = c.type
      }

      cIsMem = isMemoryCue(c) ? "memory" : "hot"
      cIsLoop = isLoop(c) ? "loop" : "cue"
    }

    _helpers.Log("  ❌ Missing cue[" + k + "]: name=\"" + cName + "\", startTime=" + cStart + ", position=" + cPos + ", type=" + cType + ", " + cIsMem + ", " + cIsLoop)
  }

  setTrackCustomTag(track, "error")
  hadError = true
} else {
  track.cuepoints = newCuepoints;
}

// Log final state with clear indication of save status
if (hadError) {
  logDiagnostic(track, "FINAL CUEPOINT STATE (ORIGINAL - NO CHANGES SAVED)");
  
  _helpers.Log("");
  _helpers.Log("⚠️  --- PROPOSED CHANGES (NOT APPLIED TO TRACK) ---");
  if (changes.length > 0) {
    _helpers.Log("The following changes were calculated but DISCARDED due to errors:");
    for (var i = 0; i < changes.length; i++) {
      _helpers.Log("  ✗ " + changes[i]);
    }
  } else {
    _helpers.Log("No changes were calculated.");
  }
  _helpers.Log("");
  _helpers.Log("🔴 TRACK NOT MODIFIED: Original cuepoints preserved.");
} else {
  logDiagnostic(track, "FINAL CUEPOINT STATE (SAVED SUCCESSFULLY)");
  
  _helpers.Log("--- CHANGES SUMMARY (APPLIED & SAVED) ---");
  if (changes.length > 0) {
    for (var i = 0; i < changes.length; i++) {
      _helpers.Log("  ✓ " + changes[i]);
    }
  } else {
    _helpers.Log("No changes made.");
  }
  _helpers.Log("");
  _helpers.Log("✅ TRACK MODIFIED: Changes successfully saved.");
}

  
  // ============================================================================
  // PHASE 6: TEMPLATE EVALUATION
  // ============================================================================
  // DEPENDS ON: Phase 5 having completed successfully
  //   - Expects: cuepoints already sorted by position
  //   - Expects: cue.data.rekordbox.originalNum correctly set
  //   - Expects: Colors already mapped to Rekordbox format


  if (!hadError) {
    _helpers.Log("--- PHASE 6: TEMPLATE EVALUATION ---")

    // Removed try-catch to expose actual error from evaluateTrackCompleteness
    var evaluation = evaluateTrackCompleteness(track.cuepoints || [])

    // var evaluation = null
    // try {
    //   evaluation = evaluateTrackCompleteness(track.cuepoints || [])
    // } catch (ex) {
    //   _helpers.Log("✗ Template evaluation crashed")
    //   setTrackCustomTag(track, "error")
    //   hadError = true
    // }

    // Hard guard: if evaluation fails for any reason, do not crash the whole run
    if (!evaluation) {
      _helpers.Log("✗ Template Status: ERROR (evaluation returned null/undefined)")
      setTrackCustomTag(track, "error")
      hadError = true
    } else {
      // CRITICAL: define locals so Phase 6 can never throw ReferenceError on bare identifiers
      var presentCount = (typeof evaluation.presentCount === "number") ? evaluation.presentCount : 0
      var requiredCount = (typeof evaluation.requiredCount === "number") ? evaluation.requiredCount : 0


      var introConfig = getCueTypeConfig("INTRO")
      var d1Config = getCueTypeConfig("DROP1")
      var d2Config = getCueTypeConfig("DROP2")
      var brkdConfig = getCueTypeConfig("BREAKDOWN")
      var endConfig = getCueTypeConfig("END")
      var emrgConfig = getCueTypeConfig("EMERGENCY")
      var hotEmrgConfig = getCueTypeConfig("HOT_EMERGENCY")
      var d1m32 = getMinus32Config("DROP1")
      var d2m32 = getMinus32Config("DROP2")
      var brkdm32 = getMinus32Config("BREAKDOWN")
      var endm32 = getMinus32Config("END")


      _helpers.Log("Required cues present: " + presentCount + "/" + requiredCount)
      _helpers.Log("Partial threshold: " + (templatePartialThreshold * 100) + "%")


      if (introConfig) { _helpers.Log("  " + introConfig.name + ": " + (evaluation.required.intro ? "YES ✓" : "NO ✗")) }
      if (d1Config) { _helpers.Log("  " + d1Config.name + ": " + (evaluation.required.d1 ? "YES ✓" : "NO ✗")) }
      if (d1m32) { _helpers.Log("  " + d1m32.name + ": " + (evaluation.required.d132 ? "YES ✓" : "NO ✗")) }
      if (brkdConfig) { _helpers.Log("  " + brkdConfig.name + ": " + (evaluation.required.brkd ? "YES ✓" : "NO ✗")) }
      if (brkdm32) { _helpers.Log("  " + brkdm32.name + ": " + (evaluation.required.brkd32 ? "YES ✓" : "NO ✗")) }
      if (d2Config) { _helpers.Log("  " + d2Config.name + ": " + (evaluation.required.d2 ? "YES ✓" : "NO ✗")) }
      if (d2m32) { _helpers.Log("  " + d2m32.name + ": " + (evaluation.required.d232 ? "YES ✓" : "NO ✗")) }
      if (endConfig) { _helpers.Log("  " + endConfig.name + ": " + (evaluation.required.end ? "YES ✓" : "NO ✗")) }
      if (endm32) { _helpers.Log("  " + endm32.name + ": " + (evaluation.required.end32 ? "YES ✓" : "NO ✗")) }
      if (hotEmrgConfig) { _helpers.Log("  " + hotEmrgConfig.name + " Loop [" + hotEmrgConfig.reservedPosition + "]: " + (evaluation.required.hotEmrgLoop ? "YES ✓" : "NO ✗")) }
      if (emrgConfig) { _helpers.Log("  " + emrgConfig.name + " Memory Loop [" + emrgConfig.reservedPosition + "]: " + (evaluation.required.emrgLoop ? "YES ✓" : "NO ✗")) }


      // Status is based on ALL enabled/required cues (your intended logic)
      if (evaluation.allPresent) {
        _helpers.Log("✓ Template Status: COMPLETE")
        setTrackCustomTag(track, "complete")
      } else if (evaluation.mostPresent) {
        _helpers.Log("⚠ Template Status: PARTIAL")
        setTrackCustomTag(track, "partial")
      } else {
        _helpers.Log("✗ Template Status: ERROR (below " + (templatePartialThreshold * 100) + "% threshold)")
        setTrackCustomTag(track, "error")
      }
    }
  }

  
    if (!hadError) {
      tracksUpdated++;
    }
  }

}



_helpers.Log(headerSep);
_helpers.Log("### SET REKORDBOX CUEPOINT TEMPLATE " + PLUGIN_VERSION +  " - COMPLETE");
_helpers.Log(headerSep);
_helpers.Log("✓ Updated: " + tracksUpdated);
_helpers.Log("✗ Skipped: " + tracksSkipped);
_helpers.Log(headerSep);
