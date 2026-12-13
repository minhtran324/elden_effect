export const OBS_RECONNECT_SCRIPT = String.raw`local obs = obslua
local root = os.getenv('LOCALAPPDATA')
local refreshed = {}

local function source_port(url)
    local address = url:match('^[^?#]+') or ''
    local authority, route = address:match('^http://([^/]+)/([^/]+)$')
    if not authority or (route ~= 'jar.html' and route ~= 'overlay.html') then return nil end
    authority = authority:lower()
    for _, host in ipairs({'localhost', '127.0.0.1', '[::1]'}) do
        if authority == host then return 80 end
        local prefix = host .. ':'
        if authority:sub(1, #prefix) == prefix then
            return tonumber(authority:sub(#prefix + 1):match('^%d+$'))
        end
    end
    return nil
end

local function studio_instance(port)
    local marker = root .. '/EldenEffect/obs/ready-' .. port .. '.json'
    local file = io.open(marker, 'r')
    if not file then return nil end
    local contents = file:read('*a')
    file:close()
    return contents and contents:match('"instanceId"%s*:%s*"([a-f0-9%-]+)"')
end

local function check_sources()
    local sources = obs.obs_enum_sources()
    if not sources then return end
    local instances = {}
    local current = {}
    for _, source in ipairs(sources) do
        if obs.obs_source_get_unversioned_id(source) == 'browser_source' then
            local settings = obs.obs_source_get_settings(source)
            local url = obs.obs_data_get_string(settings, 'url')
            local port = not obs.obs_data_get_bool(settings, 'is_local_file') and source_port(url)
            obs.obs_data_release(settings)
            if port then
                if instances[port] == nil then instances[port] = studio_instance(port) or false end
                local id = obs.obs_source_get_uuid and obs.obs_source_get_uuid(source) or obs.obs_source_get_name(source)
                local key = id .. '\n' .. url
                current[key] = refreshed[key]
                if instances[port] and instances[port] ~= refreshed[key] then
                    local props = obs.obs_source_properties(source)
                    if props then
                        local button = obs.obs_properties_get(props, 'refreshnocache')
                        if button then
                            obs.obs_property_button_clicked(button, source)
                            current[key] = instances[port]
                            obs.script_log(obs.LOG_INFO, 'Da ket noi lai nguon ' .. obs.obs_source_get_name(source))
                        end
                        obs.obs_properties_destroy(props)
                    end
                end
            end
        end
    end
    obs.source_list_release(sources)
    refreshed = current
end

function script_description()
    return 'Tu tai lai nguon Hu qua va Video EldenEffect khi Studio khoi dong. Giu nguyen URL va cau hinh nguon trong OBS.'
end

function script_load(settings)
    if root then obs.timer_add(check_sources, 1000) end
end

function script_unload()
    obs.timer_remove(check_sources)
end
`;
