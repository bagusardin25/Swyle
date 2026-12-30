//! What each platform says about itself. The starting point, never the last word: a creator's own
//! numbers win. Sources and dates are in the project's platform notes.

use crate::types::Platform;

/// Statements the platform has made in public, in words an expert can use.
pub fn says(platform: Platform) -> &'static [&'static str] {
    match platform {
        Platform::Tiktok => &["Watching a longer video to the end is a strong sign of interest.", "Follower count and past hits don't directly decide who sees a video.", "The caption, sounds and hashtags help it understand the topic.", "Copies of other videos aren't recommended."],
        Platform::Instagram => &["Leaving a reel before three seconds counts against it.", "It predicts whether people will share it, finish it and like it.", "Low resolution, watermarks, no sound, borders or mostly text reduce reach.", "Copied content can lose recommendations to people who don't follow you."],
        Platform::Shorts | Platform::Youtube => &["It looks at how long people watch, what share they watch, and whether they chose it or swiped away.", "It asks viewers if they were satisfied.", "No format is favoured over another.", "At most three hashtags show near the title."],
        Platform::Linkedin | Platform::Newsletter => &[],
        Platform::X => &["Its ranking code multiplies the chance of each action by a weight. Replies and quotes weigh more than likes.", "The chance of 'not interested' counts heavily against a post.", "Several posts in a row from one account are scored lower.", "It predicts how long people will read."],
    }
}

/// What we can read from an account once it is connected.
pub fn reads(platform: Platform) -> &'static str {
    match platform {
        Platform::Tiktok => "Views, likes, comments and shares. TikTok doesn't share watch time.",
        Platform::Instagram => "Reach, saves, sends, and how many skip in the first 3 seconds.",
        Platform::Shorts | Platform::Youtube => "Views, and the second-by-second curve of who is still watching.",
        Platform::Linkedin | Platform::Newsletter => "Nothing automatically. You can send a screenshot.",
        Platform::X => "Views, replies and likes on your own posts.",
    }
}
