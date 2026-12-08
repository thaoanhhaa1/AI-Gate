use crate::config;

pub fn read_log(id: &str, take: usize) -> Result<String, String> {
    let file = match id {
        "nine_router" => "nine_router.log",
        "agent_router" => "agent_router.log",
        "xingchi" => "xingchi.log",
        "api_host" => "api-host.log",
        _ => return Err(format!("Log không hợp lệ: {id}")),
    };

    let path = config::log_dir().join(file);
    if !path.exists() {
        return Ok(format!("(chưa có log: {})", path.display()));
    }

    let raw = std::fs::read_to_string(&path)
        .map_err(|err| format!("Không đọc được {}: {err}", path.display()))?;

    let lines: Vec<&str> = raw.lines().collect();
    let take = take.max(1);
    let start = lines.len().saturating_sub(take);
    Ok(lines[start..].join("\n"))
}
