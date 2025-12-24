/**
 * Lexicon DJ Cuepoint Template Plugin v2.5.0
 * =============================================
 * Standardizes DJ track cuepoints for CDJ2000NXS2+ workflow
 * 
 * CORE FEATURES:
 * - Converts asterisk prefixes → apostrophe memory cues
 * - Detects blank drop patterns → D1/D2 standardization  
 * - Normalizes names/colors for 9 standard cue types
 * - Manages hot (0-7) vs memory (8+) cue positioning
 * - Creates HOT EMRG mirror of memory EMRG loop at [7]
 * - 11-point template completeness evaluation
 * 
 * NON-DESTRUCTIVE: Never deletes/moves existing cues without user action
 * 
 * PHASES: 1→2→3→4→5→6
 * 
 * CRITICAL FIXES IN v2.3.0:
 * ✅ Phase 5 BUILDS HOT EMRG at [7] by mirroring EMRG memory loop timings
 * ✅ Reserves [0]=MIX>, [1]=MIX<, [2]=D1, [6]=D2, [7]=HOT EMRG
 * ✅ Remaining hot cues fill [3-5] only (not [7])
 * ✅ Memory cues at [8+] in chronological order by startTime
 * ✅ getNormalizedCueName() handles D1/Drop1, D2/Drop2, "End Loop"→'EMRG
 * ✅ Cleaner array structure: HOT [0-7] + MEMORY [8+]
 * 
 * CRITICAL FIXES IN v2.4.0:
 * ✅ REMOVED ALL continue/break STATEMENTS (Lexicon API v4 incompatible)
 * ✅ Phase 2: BLANK DROP DETECTION uses flag-based control (blankDropProcessed)
 * ✅ Phase 4: LOOP SEARCHING uses emrgFound flag instead of break
 * ✅ Phase 6: ERROR HANDLING uses hadError flag + nested if statements
 * ✅ All loop iterations complete naturally (no early exits)
 * ✅ Lexicon v4 API FULLY COMPLIANT - READY FOR PRODUCTION
 * 
 * CRITICAL FIXES IN v2.5.0:
 * ✅ Fixed final continue statement in main loop (skipTrack flag)
 * ✅ Position [8] stays empty when no EMRG (memory cues start at [9])
 * ✅ HOT EMRG always syncs timings from 'EMRG master loop
 * ✅ Prevents duplicate HOT EMRG creation when one already exists
 */


const TIMING_TOLERANCE_MS = 2;
const typeMap = {"1": "Normal cue", "2": "Fade-in", "3": "Fade-out", "4": "Load marker", "5": "Loop"};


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
 * Convert asterisk memory prefix (*) → apostrophe prefix (')
 * Preserves Rekordbox/Lexicon memory cue convention
 * @param {string|null|undefined} name - Cue name
 * @returns {string|null|undefined} Normalized name
 */
function normalizeMemoryPrefix(name) {
  if (!name) return name;
  if (name.charAt(0) === '*') {
    return "'" + name.substring(1);
  }
  return name;
}


/**
 * Normalize color names (violet_light/blue_violet → violet)
 * @param {string|null|undefined} color - Color name
 * @returns {string|null|undefined} Normalized color
 */
function normalizeColor(color) {
  if (!color) return color;
  if (color === "violet_light" || color === "blue_violet") return "violet";
  return color;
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
  if (!cue || !cue.data) return false;
  if (!cue.data.rekordbox) return false;
  if (cue.data.rekordbox.originalNum === undefined) return false;
  return cue.data.rekordbox.originalNum === -1;
}


/**
 * Check if cue is a loop (type === "5")
 * Only loops have startTime and endTime fields per Lexicon schema
 * @param {Object|null|undefined} cue - Cue object
 * @returns {boolean} True if loop
 */
function isLoop(cue) {
  return cue && cue.type === "5";
}


// ============================================================================
// MEMORY CUE MANIPULATION
// ============================================================================


/**
 * Mark cue as memory cue (rekordbox.originalNum = -1)
 * @param {Object|null|undefined} cue - Cue object
 */
function setMemoryCue(cue) {
  if (!cue) return;
  if (!cue.data) cue.data = {};
  if (!cue.data.rekordbox) cue.data.rekordbox = {};
  cue.data.rekordbox.originalNum = -1;
}


/**
 * Clear memory cue flag (rekordbox.originalNum = 0)
 * @param {Object|null|undefined} cue - Cue object
 */
function clearMemoryCue(cue) {
  if (!cue) return;
  if (!cue.data) cue.data = {};
  if (!cue.data.rekordbox) cue.data.rekordbox = {};
  cue.data.rekordbox.originalNum = 0;
}


// ============================================================================
// TIMING HELPER (2ms Tolerance)
// ============================================================================


/**
 * Compare two timestamps with floating-point tolerance (±2ms)
 * Prevents false negatives due to FP rounding errors from different sources
 * @param {number} t1 - First timestamp in milliseconds
 * @param {number} t2 - Second timestamp in milliseconds
 * @returns {boolean} True if times are within tolerance
 */
function timesMatch(t1, t2) {
  if (typeof t1 !== "number" || typeof t2 !== "number") return false;
  return Math.abs(t1 - t2) <= TIMING_TOLERANCE_MS;
}


// ============================================================================
// VISUALIZATION HELPERS
// ============================================================================


/**
 * Convert color name to emoji square for logging
 * @param {string|null|undefined} color - Color name
 * @returns {string} Emoji or empty string
 */
function getColorSquare(color) {
  if (!color) return "";
  color = color.toLowerCase();
  if (color === "green") return "🟩";
  if (color === "yellow") return "🟨";
  if (color === "orange") return "🟧";
  if (color === "red") return "🟥";
  if (color === "blue") return "🟦";
  if (color === "violet" || color === "purple" || color === "violet_light" || color === "blue_violet") return "🟪";
  if (color === "white") return "⬜";
  if (color === "magenta" || color === "pink") return "🩷";
  if (color === "aqua" || color === "cyan") return "🩵";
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
  if (cue === null) {
    _helpers.Log(prefix + "[" + index + "] pos:" + index + " <EMPTY> | (no cue)");
    return;
  }
  var name = cue.name || "(empty)";
  var color = cue.color || "(no color)";
  var position = cue.position !== undefined ? cue.position : "undefined";
  var isMem = isMemoryCue(cue);
  var isLp = isLoop(cue);
  var isActiveLp = cue.activeLoop === true;
  var colorSq = getColorSquare(color);
  
  var typeLabel = "";
  if (isLp && isActiveLp) {
    typeLabel = (isMem ? "Memory" : "Hot") + " Loop (ACTIVE 🔁❗)";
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
 * Log complete track diagnostic (before/after snapshots)
 * @param {Object} track - Track object
 * @param {string} title - Section title
 */
function logDiagnostic(track, title) {
  var sep = "================================================================================";
  _helpers.Log("\n" + sep);
  _helpers.Log(title);
  _helpers.Log(sep);
  _helpers.Log("Track: \"" + track.artist + " - " + track.title + "\"");
  _helpers.Log("Total cuepoints: " + track.cuepoints.length + "\n");
  for (var i = 0; i < track.cuepoints.length; i++) {
    logCueDetails(track.cuepoints[i], i, "  ");
  }
  _helpers.Log(sep + "\n");
}


// ============================================================================
// CUE NAME NORMALIZATION MAPPING
// ============================================================================


/**
 * Map messy cue names to standardized names
 * Handles 9 standard cue types: D1, D2, -32D1, -32D2, BRKD, -32BRKD, END, -32END, INTRO, End Loop
 * @param {string|null|undefined} name - Original cue name
 * @returns {string|null} Standardized name or null if no match
 */
function getNormalizedCueName(name) {
  var n = normalize(name);
  var baseName = n.split("(")[0].trim();
  
  // D1 variants (includes "drop 1")
  if (baseName === "d1" || baseName === "drop 1" || baseName === "'d1" || baseName === "*d1") return "D1";
  
  // D2 variants (includes "drop 2")
  if (baseName === "d2" || baseName === "drop 2" || baseName === "'d2" || baseName === "*d2") return "D2";
  
  // -32D1 variants (16-bar lead-ins)
  if (baseName === "-32d1" || baseName === "-32 d1" || baseName === "'-32d1" || baseName === "' -32d1" || 
      baseName === "'-32 d1" || baseName === "' -32 d1" || baseName === "*-32d1" || baseName === "* -32d1" || 
      baseName === "*-32 d1" || baseName === "* -32 d1") return "'-32D1";
  
  // -32D2 variants
  if (baseName === "-32d2" || baseName === "-32 d2" || baseName === "'-32d2" || baseName === "' -32d2" || 
      baseName === "'-32 d2" || baseName === "' -32 d2" || baseName === "*-32d2" || baseName === "* -32d2" || 
      baseName === "*-32 d2" || baseName === "* -32 d2") return "'-32D2";
  
  // BRKD variants
  if (baseName === "'brkd" || baseName === "brkd" || baseName === "breakdown" || baseName === "*brkd") return "'BRKD";
  
  // -32BRKD variants
  if (baseName === "'-32brkd" || baseName === "-32brkd" || baseName === "'-32 brkd" || baseName === "-32 brkd" ||
      baseName === "'-32breakdown" || baseName === "-32breakdown" || baseName === "'-32 breakdown" || baseName === "-32 breakdown" ||
      baseName === "*-32brkd" || baseName === "*-32 brkd" || baseName === "*-32breakdown" || baseName === "*-32 breakdown") return "'-32BRKD";
  
  // END variants
  if (baseName === "'end" || baseName === "end" || baseName === "end / fade-out" || baseName === "end/fade-out" || 
      baseName === "*end" || baseName === "*end / fade-out" || baseName === "*end/fade-out") return "'END";
  
  // -32END variants
  if (baseName === "'-32end" || baseName === "-32end" || baseName === "'-32 end" || baseName === "-32 end" ||
      baseName === "'-32 end / fade-out" || baseName === "-32 end / fade-out" || baseName === "'-32end/fade-out" || 
      baseName === "-32end/fade-out" || baseName === "'-32 end/fade-out" || baseName === "-32 end/fade-out" ||
      baseName === "*-32end" || baseName === "*-32 end" || baseName === "*-32 end / fade-out" || 
      baseName === "*-32end/fade-out" || baseName === "*-32 end/fade-out") return "'-32END";
  
  // INTRO variants
  if (baseName === "'intro" || baseName === "intro" || baseName === "start" || baseName === "start cue" || baseName === "*intro") return "'INTRO";
  
  // End Loop variants (EMRG memory loop)
  if (baseName === "'end loop" || baseName === "end loop" || baseName === "'emrg" || baseName === "emrg" || 
      baseName === "'emergency" || baseName === "emergency" || baseName === "*end loop" || baseName === "*emrg" || 
      baseName === "*emergency") return "'EMRG";
  
  return null;
}


/**
 * Determine if normalized cue should be marked as memory cue
 * @param {string} normalizedName - Standardized cue name
 * @returns {boolean} True if should be memory cue
 */
function shouldBeMemoryCue(normalizedName) {
  if (normalizedName === "D1" || normalizedName === "D2") return false;
  if (normalizedName === "'INTRO" || normalizedName === "'BRKD" || normalizedName === "'END") return true;
  if (normalizedName === "'-32D1" || normalizedName === "'-32D2" || normalizedName === "'-32BRKD" || normalizedName === "'-32END") return true;
  if (normalizedName === "'EMRG") return true;
  return false;
}


/**
 * Get expected color for standardized cue name
 * @param {string} normalizedName - Standardized cue name
 * @returns {string|null} Expected color or null
 */
function getExpectedColor(normalizedName) {
  if (normalizedName === "D1" || normalizedName === "'-32D1") return "green";
  if (normalizedName === "D2" || normalizedName === "'-32D2") return "yellow";
  if (normalizedName === "'BRKD" || normalizedName === "'-32BRKD") return "violet";
  if (normalizedName === "'END" || normalizedName === "'-32END") return "red";
  if (normalizedName === "'INTRO") return "blue";
  if (normalizedName === "'EMRG") return "orange";
  return null;
}


/**
 * Check if cue name matches "MIX >" (intro mix-in marker)
 * @param {string} name - Cue name
 * @returns {boolean} True if matches
 */
function matchesMixIn(name) {
  var n = normalize(name);
  return n === "mix >" || n === "mix>" || n === "'mix >" || n === "'mix>" || n === "*mix >" || n === "*mix>";
}


/**
 * Check if cue name matches "MIX <" (outro mix-out marker)
 * @param {string} name - Cue name
 * @returns {boolean} True if matches
 */
function matchesMixOut(name) {
  var n = normalize(name);
  return n === "mix <" || n === "mix<" || n === "'mix <" || n === "'mix<" || n === "*mix <" || n === "*mix<";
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
    if (_vars.customTagCategories[i].label === categoryLabel) {
      lexiconCategory = _vars.customTagCategories[i];
      i = _vars.customTagCategories.length;
    }
  }
  
  if (!lexiconCategory) {
    _helpers.Log("ERROR: Could not find custom tag category '" + categoryLabel + "'");
    return null;
  }
  
  for (var j = 0; j < _vars.customTags.length; j++) {
    var tag = _vars.customTags[j];
    if (tag.label === tagLabel && tag.categoryId === lexiconCategory.id) {
      return tag;
    }
  }
  
  _helpers.Log("ERROR: Could not find custom tag '" + tagLabel + "' in category '" + categoryLabel + "'");
  return null;
}


/**
 * Set custom tag on track, replacing any previous status tag
 * Removes old "LXC Cue Complete/Partial/Error" tags first
 * @param {Object} track - Track object
 * @param {string} tagLabel - Tag label to set (e.g., "LXC Cue Complete")
 */
function setTrackCustomTag(track, tagLabel) {
  if (!_vars.customTagCategories || !_vars.customTags) {
    _helpers.Log("WARNING: Custom tags not available. Skipping tag assignment.");
    return;
  }
  
  if (!track.tags) track.tags = [];
  
  var lexiconCategory = null;
  for (var i = 0; i < _vars.customTagCategories.length; i++) {
    if (_vars.customTagCategories[i].label === "Lexicon") {
      lexiconCategory = _vars.customTagCategories[i];
      i = _vars.customTagCategories.length;
    }
  }
  
  if (!lexiconCategory) {
    _helpers.Log("ERROR: Could not find 'Lexicon' custom tag category");
    return;
  }
  
  var tagsToRemove = [];
  for (var i = 0; i < _vars.customTags.length; i++) {
    var tag = _vars.customTags[i];
    if (tag.categoryId === lexiconCategory.id && 
        (tag.label === "LXC Cue Complete" || 
         tag.label === "LXC Cue Partial" || 
         tag.label === "LXC Cue Error")) {
      tagsToRemove.push(tag.id);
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
  
  var targetTag = findCustomTag(tagLabel, "Lexicon");
  if (targetTag) {
    track.tags.push(targetTag.id);
    _helpers.Log("Set custom tag: " + tagLabel);
  }
}


// ============================================================================
// TEMPLATE EVALUATION
// ============================================================================


/**
 * Evaluate track completeness against 11-point template
 * Checks for 9 standard cues + 2 emergency loops
 * @param {Array} cues - Array of cuepoint objects
 * @returns {Object} Evaluation results with presence and color correctness flags
 */
function evaluateTrackCompleteness(cues) {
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
    emrgLoop: false
  };
  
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
    emrgLoop: false
  };
  
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i];
    if (cue !== null) {
      var name = cue.name || "";
      
      if (name === "'INTRO") {
        required.intro = true;
        colorCorrect.intro = (cue.color === "blue" && isMemoryCue(cue));
      } else if (name === "D1") {
        required.d1 = true;
        colorCorrect.d1 = (cue.color === "green" && !isMemoryCue(cue));
      } else if (name === "'-32D1") {
        required.d132 = true;
        colorCorrect.d132 = (cue.color === "green" && isMemoryCue(cue));
      } else if (name === "'BRKD") {
        required.brkd = true;
        colorCorrect.brkd = (cue.color === "violet" && isMemoryCue(cue));
      } else if (name === "'-32BRKD") {
        required.brkd32 = true;
        colorCorrect.brkd32 = (cue.color === "violet" && isMemoryCue(cue));
      } else if (name === "D2") {
        required.d2 = true;
        colorCorrect.d2 = (cue.color === "yellow" && !isMemoryCue(cue));
      } else if (name === "'-32D2") {
        required.d232 = true;
        colorCorrect.d232 = (cue.color === "yellow" && isMemoryCue(cue));
      } else if (name === "'END") {
        required.end = true;
        colorCorrect.end = (cue.color === "red" && isMemoryCue(cue));
      } else if (name === "'-32END") {
        required.end32 = true;
        colorCorrect.end32 = (cue.color === "red" && isMemoryCue(cue));
      }
      
      // Check for HOT EMRG at position [7] (hot loop, not memory)
      if (isLoop(cue) && !isMemoryCue(cue) && cue.color === "orange" && cue.position === 7) {
        var n = normalize(name);
        if (n.indexOf("hot emrg") !== -1) {
          required.hotEmrgLoop = true;
          colorCorrect.hotEmrgLoop = true;
        }
      }
      
      // Check for EMRG memory loop at position [8]
      if (isLoop(cue) && isMemoryCue(cue) && cue.color === "orange" && cue.position === 8) {
        var n = normalize(name);
        if (n.indexOf("emrg") !== -1 || n.indexOf("emergency") !== -1) {
          required.emrgLoop = true;
          colorCorrect.emrgLoop = true;
        }
      }
    }
  }
  
  var requiredCount = 0;
  var presentCount = 0;
  var colorCorrectCount = 0;
  
  for (var key in required) {
    if (required.hasOwnProperty(key)) {
      requiredCount++;
      if (required[key]) {
        presentCount++;
        if (colorCorrect[key]) {
          colorCorrectCount++;
        }
      }
    }
  }
  
  var allPresent = presentCount === requiredCount;
  var allColorsCorrect = colorCorrectCount === presentCount;
  var mostPresent = presentCount >= (requiredCount * 0.7);
  
  return {
    allPresent: allPresent,
    allColorsCorrect: allColorsCorrect,
    mostPresent: mostPresent,
    presentCount: presentCount,
    requiredCount: requiredCount,
    required: required,
    colorCorrect: colorCorrect,
    colorCorrectCount: colorCorrectCount
  };
}


// ============================================================================
// MAIN PROCESSING LOOP
// ============================================================================


var headerSep = "################################################################################";
_helpers.Log("\n" + headerSep);
_helpers.Log("### UPDATE CUEPOINT TEMPLATE - START");
_helpers.Log(headerSep);
_helpers.Log("Processing " + _vars.tracksSelected.length + " track(s)...\n");


var tracksUpdated = 0;
var tracksSkipped = 0;


for (var trackIndex = 0; trackIndex < _vars.tracksSelected.length; trackIndex++) {
  var track = _vars.tracksSelected[trackIndex];
  var trackSep = "================================================================================";
  _helpers.Log("\n\n" + trackSep);
  _helpers.Log("PROCESSING TRACK: \"" + track.artist + " - " + track.title + "\"");
  _helpers.Log(trackSep);
  
  var cues = track.cuepoints || [];
  var skipTrack = false;
  if (cues.length === 0) {
    _helpers.Log("No cuepoints, skipping.");
    setTrackCustomTag(track, "LXC Cue Error");
    tracksSkipped++;
    skipTrack = true;
  }

  if (!skipTrack) {
    logDiagnostic(track, "INITIAL STATE");
    var changes = [];
    var hadError = false;
  
  // ========== PHASE 1: ASTERISK TO APOSTROPHE CONVERSION ==========
  _helpers.Log("\n--- PHASE 1: ASTERISK TO APOSTROPHE CONVERSION ---");
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i];
    var oldName = cue.name || "";
    if (oldName.charAt(0) === '*') {
      cue.name = normalizeMemoryPrefix(oldName);
      changes.push("Cue[" + i + "]: name \"" + oldName + "\" -> \"" + cue.name + "\"");
      _helpers.Log("Converted asterisk: \"" + oldName + "\" -> \"" + cue.name + "\"");
      if (!isMemoryCue(cue)) {
        setMemoryCue(cue);
        changes.push("Cue[" + i + "]: set as memory cue");
      }
    }
    var oldColor = cue.color;
    cue.color = normalizeColor(cue.color);
    if (oldColor !== cue.color) {
      changes.push("Cue[" + i + "]: color \"" + oldColor + "\" -> \"" + cue.color + "\"");
      _helpers.Log("Normalized color: \"" + oldColor + "\" -> \"" + cue.color + "\"");
    }
  }
  
  // ========== PHASE 2: BLANK DROP DETECTION ==========
  _helpers.Log("\n--- PHASE 2: BLANK DROP DETECTION ---");
  var blankDropProcessed = false;
  if (cues.length >= 4 && !blankDropProcessed) {
    var name0 = cues[0].name || "";
    var name1 = cues[1].name || "";
    var name2 = cues[2].name || "";
    var name3 = cues[3].name || "";
    var allBlank = name0 === "" && name1 === "" && name2 === "" && name3 === "";
    var allCueN = name0 === "Cue 1" && name1 === "Cue 2" && name2 === "Cue 3" && name3 === "Cue 4";
    
    if (allBlank || allCueN) {
      var c0 = cues[0].color;
      var c1 = cues[1].color;
      var c2 = cues[2].color;
      var c3 = cues[3].color;
      var purpleViolet = function(c) { return c === "violet" || c === "blue_violet" || c === "violet_light"; };
      var isGreen = function(c) { return c === "green"; };
      
      if (c0 && c1 && c2 && c3 && purpleViolet(c0) && isGreen(c1) && purpleViolet(c2) && isGreen(c3)) {
        _helpers.Log("Blank drop detected.");
        cues[0].name = "'-32D1";
        cues[0].color = "green";
        setMemoryCue(cues[0]);
        changes.push("Cue[0] \"'-32D1\": converted (green, memory)");
        cues[1].name = "D1";
        changes.push("Cue[1] \"D1\": converted (green)");
        cues[2].name = "'-32D2";
        cues[2].color = "yellow";
        setMemoryCue(cues[2]);
        changes.push("Cue[2] \"'-32D2\": converted (yellow, memory)");
        cues[3].name = "D2";
        cues[3].color = "yellow";
        changes.push("Cue[3] \"D2\": converted (yellow)");
        blankDropProcessed = true;
      } else {
        _helpers.Log("Colors don't match.");
      }
    } else {
      _helpers.Log("No pattern detected.");
    }
  }
  
  // ========== PHASE 3: NAME/COLOR NORMALIZATION ==========
  _helpers.Log("\n--- PHASE 3: NAME/COLOR NORMALIZATION ---");
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i];
    var name = cue.name || "";
    
    if (!isLoop(cue)) {
      var normalizedName = getNormalizedCueName(name);
      
      if (normalizedName !== null) {
        var targetName = normalizedName;
        var shouldBeMemory = shouldBeMemoryCue(normalizedName);
        var targetColor = getExpectedColor(normalizedName);
        var needsUpdate = false;
        
        if (cue.name !== targetName || cue.color !== targetColor || isMemoryCue(cue) !== shouldBeMemory) {
          needsUpdate = true;
        }
        
        if (needsUpdate) {
          var oldName = cue.name;
          var oldColor = cue.color;
          var changeDetails = [];
          
          if (cue.name !== targetName) {
            cue.name = targetName;
            changeDetails.push("name: \"" + oldName + "\" -> \"" + targetName + "\"");
          }
          if (cue.color !== targetColor) {
            cue.color = targetColor;
            changeDetails.push("color: " + oldColor + " -> " + targetColor);
          }
          
          if (shouldBeMemory && !isMemoryCue(cue)) {
            setMemoryCue(cue);
            changeDetails.push("changed to memory cue");
          } else if (!shouldBeMemory && isMemoryCue(cue)) {
            clearMemoryCue(cue);
            changeDetails.push("changed to hot cue");
          }
          
          var changeLog = "Cue[" + i + "] \"" + targetName + "\": " + changeDetails.join(", ");
          changes.push(changeLog);
          _helpers.Log("Updated " + changeLog);
        }
      }
    }
  }
  
  // ========== PHASE 4: LOOP HANDLING & ACTIVE LOOP MANAGEMENT ==========
  _helpers.Log("\n--- PHASE 4: LOOP HANDLING & ACTIVE LOOP MANAGEMENT ---");
  
  var existingActiveMemoryLoop = null;
  var emrgLoop = null;
  
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i];
    if (isLoop(cue)) {
      var n = normalize(cue.name || "");
      var isEmrg = (n.indexOf("emrg") !== -1 || n.indexOf("emergency") !== -1);
      
      if (isEmrg) {
        emrgLoop = cue;
      }
      
      if (isMemoryCue(cue) && cue.activeLoop === true && !isEmrg) {
        existingActiveMemoryLoop = cue;
        _helpers.Log("Found existing active memory loop: \"" + cue.name + "\" at position " + cue.position);
      }
    }
  }
  
  for (var i = 0; i < cues.length; i++) {
    var cue = cues[i];
    
    if (isLoop(cue)) {
      var hadName = (cue.name || "") !== "";
      if (cue.color !== "orange") {
        cue.color = "orange";
        changes.push("Loop[" + i + "] \"" + cue.name + "\": color -> orange");
      }
      
      if (!hadName) {
        if (cue.position < 8) {
          cue.name = "Loop";
          changes.push("Loop[" + i + "] \"Loop\": named (hot)");
        } else {
          cue.name = "'Loop";
          setMemoryCue(cue);
          changes.push("Loop[" + i + "] \"'Loop\": named (memory)");
        }
      } else {
        var oldLoopName = cue.name;
        cue.name = normalizeMemoryPrefix(cue.name);
        if (oldLoopName !== cue.name) {
          changes.push("Loop[" + i + "]: name \"" + oldLoopName + "\" -> \"" + cue.name + "\"");
        }
        if (cue.name.charAt(0) === "'" && !isMemoryCue(cue)) {
          setMemoryCue(cue);
          changes.push("Loop[" + i + "]: set as memory cue");
        }
        _helpers.Log("Loop[" + i + "] \"" + cue.name + "\": keeping name");
      }
      
      var n = normalize(cue.name || "");
      var isEmrg = (n.indexOf("emrg") !== -1 || n.indexOf("emergency") !== -1);
      
      if (isEmrg && isMemoryCue(cue)) {
        if (existingActiveMemoryLoop !== null && existingActiveMemoryLoop !== cue) {
          _helpers.Log("'EMRG loop found but another memory loop (\"" + existingActiveMemoryLoop.name + "\") is already active - leaving 'EMRG inactive");
        } else if (cue.activeLoop !== true) {
          cue.activeLoop = true;
          changes.push("Loop[" + i + "] \"'EMRG\": set as active loop");
          _helpers.Log("'EMRG loop activated");
        } else {
          _helpers.Log("'EMRG loop already active");
        }
      }
    }
  }
  
  // ========== PHASE 5: POSITION SORTING ==========
  _helpers.Log("\n--- PHASE 5: POSITION SORTING ---");
  var mixInCue = null;
  var mixOutCue = null;
  var d1Cue = null;
  var d2Cue = null;
  
  for (var i = 0; i < cues.length; i++) {
    var cueName = cues[i].name || "";
    if (matchesMixIn(cueName)) mixInCue = cues[i];
    else if (matchesMixOut(cueName)) mixOutCue = cues[i];
    else if (cueName === "D1") d1Cue = cues[i];
    else if (cueName === "D2") d2Cue = cues[i];
  }
  
  if (mixInCue !== null) {
    if (!isMemoryCue(mixInCue)) {
      if (mixInCue.color !== "aqua") {
        mixInCue.color = "aqua";
        changes.push("MIX >: color -> aqua");
      }
    }
  }
  if (mixOutCue !== null) {
    if (!isMemoryCue(mixOutCue)) {
      if (mixOutCue.color !== "magenta") {
        mixOutCue.color = "magenta";
        changes.push("MIX <: color -> magenta");
      }
    }
  }
  
  var hotCues = [];
  var memoryCues = [];
  for (var i = 0; i < cues.length; i++) {
    if (isMemoryCue(cues[i])) memoryCues.push(cues[i]);
    else hotCues.push(cues[i]);
  }
  
  _helpers.Log("Found " + hotCues.length + " hot, " + memoryCues.length + " memory");
  
  // BUILD HOT CUES ARRAY [0-7]
  // Reserve: [0]=MIX>, [1]=MIX<, [2]=D1, [6]=D2, [7]=HOT EMRG, [3-5]=remaining
  var sortedHotCues = [null, null, null, null, null, null, null, null];
  var usedHotCues = [];
  var emrgMemoryLoop = null;
  
  if (mixInCue !== null) {
    if (!isMemoryCue(mixInCue)) {
      sortedHotCues[0] = mixInCue;
      usedHotCues.push(mixInCue);
    }
  }
  if (mixOutCue !== null) {
    if (!isMemoryCue(mixOutCue)) {
      sortedHotCues[1] = mixOutCue;
      usedHotCues.push(mixOutCue);
    }
  }
  if (d1Cue !== null) {
    if (!isMemoryCue(d1Cue)) {
      sortedHotCues[2] = d1Cue;
      usedHotCues.push(d1Cue);
    }
  }
  if (d2Cue !== null) {
    if (!isMemoryCue(d2Cue)) {
      sortedHotCues[6] = d2Cue;
      usedHotCues.push(d2Cue);
    }
  }
  
  // Find EMRG memory loop (will be needed for HOT EMRG mirror at [7])
  var emrgFound = false;
  for (var i = 0; i < memoryCues.length && !emrgFound; i++) {
    var cue = memoryCues[i];
    var cueName = normalize(cue.name || "");
    var isEmrg = (cueName.indexOf("emrg") !== -1 || cueName.indexOf("emergency") !== -1);
    
    if (isEmrg && isLoop(cue)) {
      emrgMemoryLoop = cue;
      _helpers.Log("Found EMRG memory loop for HOT EMRG mirror: \"" + cue.name + "\" (start: " + cue.startTime + ", end: " + cue.endTime + ")");
      emrgFound = true;
    }
  }
  
  // Find or create HOT EMRG at [7]
  var existingHotEmrg = null;
  for (var i = 0; i < hotCues.length; i++) {
    var cueName = normalize(hotCues[i].name || "");
    if (isLoop(hotCues[i]) && !isMemoryCue(hotCues[i]) && cueName.indexOf("hot emrg") !== -1) {
      existingHotEmrg = hotCues[i];
      i = hotCues.length;
    }
  }

  if (existingHotEmrg !== null) {
    if (emrgMemoryLoop !== null) {
      if (existingHotEmrg.startTime !== emrgMemoryLoop.startTime || existingHotEmrg.endTime !== emrgMemoryLoop.endTime) {
        existingHotEmrg.startTime = emrgMemoryLoop.startTime;
        existingHotEmrg.endTime = emrgMemoryLoop.endTime;
        changes.push("HotEmrg[7]: synced timings to match 'EMRG (start: " + emrgMemoryLoop.startTime + ", end: " + emrgMemoryLoop.endTime + ")");
        _helpers.Log("HOT EMRG timings updated to match 'EMRG master loop");
      } else {
        _helpers.Log("Found existing HOT EMRG loop - timings already match 'EMRG");
      }
    } else {
      _helpers.Log("Found existing HOT EMRG loop - no 'EMRG to sync with");
    }
    sortedHotCues[7] = existingHotEmrg;
    usedHotCues.push(existingHotEmrg);
  } else if (emrgMemoryLoop !== null) {

    var newHotEmrg = {
      name: "HOT EMRG",
      position: 7,
      startTime: emrgMemoryLoop.startTime,
      endTime: emrgMemoryLoop.endTime,
      color: "orange",
      type: "5",
      data: {}
    };
    sortedHotCues[7] = newHotEmrg;
    changes.push("HotEmrg[7]: created mirror loop \"HOT EMRG\" (start: " + newHotEmrg.startTime + ", end: " + newHotEmrg.endTime + ")");
    _helpers.Log("Created HOT EMRG at position [7] mirroring EMRG memory loop timings");
  } else {
    _helpers.Log("WARNING: No EMRG memory loop found - position [7] will remain empty");
  }

  
  var remainingHotCues = [];
  for (var i = 0; i < hotCues.length; i++) {
    var used = false;
    for (var j = 0; j < usedHotCues.length; j++) {
      if (hotCues[i] === usedHotCues[j]) used = true;
    }
    if (!used) remainingHotCues.push(hotCues[i]);
  }
  
  // Build list of available slots for remaining hot cues
  // Exclude reserved positions: [0]=MIX>, [1]=MIX<, [2]=D1, [6]=D2, [7]=HOT EMRG
  var availableSlots = [];
  for (var i = 0; i < 8; i++) {
    if (sortedHotCues[i] === null) availableSlots.push(i);
  }
  
  if (remainingHotCues.length > availableSlots.length) {
    _helpers.Log("ERROR: Too many hot cues (" + hotCues.length + " found). Max 7 slots available when HOT EMRG reserved at [7].");
    setTrackCustomTag(track, "LXC Cue Error");
    hadError = true;
    tracksSkipped++;
  } else {
    for (var i = 0; i < remainingHotCues.length; i++) {
      sortedHotCues[availableSlots[i]] = remainingHotCues[i];
    }
  
  }
  
  // BUILD MEMORY CUES ARRAY [8+]
  // Step 1: Extract EMRG from memory cues (will be locked at [8])
  var emrgMemoryLoopForArray = null;
  var otherMemoryCues = [];
  
  for (var i = 0; i < memoryCues.length; i++) {
    var cue = memoryCues[i];
    var cueName = normalize(cue.name || "");
    var isEmrg = (cueName.indexOf("emrg") !== -1 || cueName.indexOf("emergency") !== -1);
    
    if (isEmrg && isLoop(cue)) {
      emrgMemoryLoopForArray = cue;
    } else {
      otherMemoryCues.push(cue);
    }
  }
  
  // Step 2: Sort all OTHER memory cues by startTime (ascending: earliest → latest)
  // Manual bubble sort to avoid preprocessor function parameter issues
  for (var i = 0; i < otherMemoryCues.length - 1; i++) {
    for (var j = 0; j < otherMemoryCues.length - 1 - i; j++) {
      if (otherMemoryCues[j].startTime > otherMemoryCues[j + 1].startTime) {
        var temp = otherMemoryCues[j];
        otherMemoryCues[j] = otherMemoryCues[j + 1];
        otherMemoryCues[j + 1] = temp;
      }
    }
  }

  
  // Step 3: Build final sorted memory cues: [8] = EMRG (locked), [9+] = sorted others
  // EMRG is guaranteed position [8], never sorted or moved
  var sortedMemoryCues = [];
  
  if (emrgMemoryLoopForArray !== null) {
    sortedMemoryCues.push(emrgMemoryLoopForArray);
  }
  
  for (var i = 0; i < otherMemoryCues.length; i++) {
    sortedMemoryCues.push(otherMemoryCues[i]);
  }
  
  // BUILD FINAL CUEPOINTS ARRAY - FILTER NULLS, PRESERVE POSITION PROPERTY
  // Position property defines CDJ slot [0-7] for hot, [8+] for memory
  // Array contains only valid cues (no nulls), but gaps exist via position values
  var newCuepoints = [];

  // Add hot cues [0-7] - assign position BEFORE adding to array, skip nulls
  for (var i = 0; i < 8; i++) {
    if (sortedHotCues[i] !== null) {
      sortedHotCues[i].position = i;
      newCuepoints.push(sortedHotCues[i]);
    }
  }

  // Add memory cues [8+] - EMRG locked at [8], others start at [9+]
  if (emrgMemoryLoopForArray !== null) {
    emrgMemoryLoopForArray.position = 8;
    newCuepoints.push(emrgMemoryLoopForArray);
  }

  for (var i = 0; i < otherMemoryCues.length; i++) {
    otherMemoryCues[i].position = i + 9;  // Start at position 9
    newCuepoints.push(otherMemoryCues[i]);
  }

  // Update track with new cuepoints array
  track.cuepoints = newCuepoints;

  logDiagnostic(track, "AFTER POSITION ASSIGNMENT");
  
  _helpers.Log("\n--- CHANGES ---");
  if (changes.length > 0) {
    for (var i = 0; i < changes.length; i++) {
      _helpers.Log("  " + changes[i]);
    }
  } else {
    _helpers.Log("No changes.");
  }
  
  // ========== PHASE 6: TEMPLATE EVALUATION ==========
  if (!hadError) {
    _helpers.Log("\n--- PHASE 6: TEMPLATE EVALUATION ---");
    var evaluation = evaluateTrackCompleteness(track.cuepoints);
    
    _helpers.Log("Required cues present: " + evaluation.presentCount + "/" + evaluation.requiredCount);
    _helpers.Log("  'INTRO: " + (evaluation.required.intro ? "YES" : "NO"));
    _helpers.Log("  D1: " + (evaluation.required.d1 ? "YES" : "NO"));
    _helpers.Log("  '-32D1: " + (evaluation.required.d132 ? "YES" : "NO"));
    _helpers.Log("  'BRKD: " + (evaluation.required.brkd ? "YES" : "NO"));
    _helpers.Log("  '-32BRKD: " + (evaluation.required.brkd32 ? "YES" : "NO"));
    _helpers.Log("  D2: " + (evaluation.required.d2 ? "YES" : "NO"));
    _helpers.Log("  '-32D2: " + (evaluation.required.d232 ? "YES" : "NO"));
    _helpers.Log("  'END: " + (evaluation.required.end ? "YES" : "NO"));
    _helpers.Log("  '-32END: " + (evaluation.required.end32 ? "YES" : "NO"));
    _helpers.Log("  HOT EMRG Loop [7]: " + (evaluation.required.hotEmrgLoop ? "YES" : "NO"));
    _helpers.Log("  EMRG Memory Loop [8]: " + (evaluation.required.emrgLoop ? "YES" : "NO"));
    
    var hotEmrgPresent = evaluation.required.hotEmrgLoop;
    var memoryEmrgPresent = evaluation.required.emrgLoop;
    
    if (hotEmrgPresent && memoryEmrgPresent) {
      _helpers.Log("\nTemplate Status: COMPLETE (both HOT EMRG [7] and EMRG [8] present)");
      setTrackCustomTag(track, "LXC Cue Complete");
    } else if (evaluation.mostPresent) {
      _helpers.Log("\nTemplate Status: PARTIAL (missing hot or memory EMRG loop)");
      setTrackCustomTag(track, "LXC Cue Partial");
    } else {
      _helpers.Log("\nTemplate Status: ERROR (too many missing cues)");
      setTrackCustomTag(track, "LXC Cue Error");
    }
    }
  
  if (!hadError) {
    tracksUpdated++;
  }
}  // Close if (!skipTrack)
}  // Close for loop



_helpers.Log("\n\n" + headerSep);
_helpers.Log("### COMPLETE");
_helpers.Log(headerSep);
_helpers.Log("Updated: " + tracksUpdated);
_helpers.Log("Skipped: " + tracksSkipped);
_helpers.Log(headerSep + "\n");
