from one_dragon_qt.services.app_setting.app_setting_provider import AppSettingProvider, SettingType

from .const import APP_ID


class DiscSettings(AppSettingProvider):
    app_id = APP_ID
    setting_type = SettingType.FLYOUT

    @staticmethod
    def get_setting_cls():
        from .flyout import DiscFlyout
        return DiscFlyout
