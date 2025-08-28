from kivy.app import App
from kivy.uix.image import Image
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.floatlayout import FloatLayout
from kivy.uix.button import Button
from kivy.uix.label import Label
from kivy.uix.spinner import Spinner
from kivy.core.window import Window
from kivy.graphics.texture import Texture
from kivy.graphics import Color, Rectangle, Ellipse
from kivy.uix.popup import Popup
from kivy.uix.gridlayout import GridLayout
from kivy.uix.scrollview import ScrollView
from kivy.clock import Clock
from kivy.uix.behaviors import ButtonBehavior
from PIL import Image as PILImage
import fitz
import json
import os
import time


PDF_PATH = "bible.pdf"
MAPPING_PATH = "bible_mapping.json"
if not os.path.exists(PDF_PATH):
    raise FileNotFoundError(PDF_PATH)
if not os.path.exists(MAPPING_PATH):
    raise FileNotFoundError(MAPPING_PATH)


pdf_doc = fitz.open(PDF_PATH)
with open(MAPPING_PATH, encoding="utf-8") as f:
    mapping = json.load(f)


current_page = 1
zoom_factor = 2


class SlideSidebar(BoxLayout):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.orientation = "vertical"
        self.size_hint_x = None
        self.closed_width = 0
        self.opened_width = 200
        self.width = self.closed_width

        self.add_widget(Label(text="Book", size_hint=(1, None), height=28, font_size=15))
        self.book_spinner = Spinner(text='Select Book', values=list(mapping.keys()), size_hint=(1, None), height=44, font_size=18)
        self.book_spinner.bind(text=self.update_chapters)
        self.add_widget(self.book_spinner)

        self.add_widget(Label(text="Chapter", size_hint=(1, None), height=28, font_size=15))
        self.chapter_spinner = Spinner(text='Select Chapter', values=[], size_hint=(1, None), height=44, font_size=18)
        self.add_widget(self.chapter_spinner)

        self.search_btn = Button(text="Go", size_hint=(1, None), height=44, background_color=(0.15, 0.65, 0.99, 1), font_size=18)
        self.add_widget(self.search_btn)
        self.add_widget(Label(size_hint=(1, 1)))

        self.slide_out()  # Start hidden

    def slide_in(self):
        self.width = self.opened_width
        self.opacity = 1
        self.disabled = False

    def slide_out(self):
        self.width = self.closed_width
        self.opacity = 0
        self.disabled = True

    def is_open(self):
        return self.width != self.closed_width

    def toggle(self):
        if self.is_open():
            self.slide_out()
        else:
            self.slide_in()

    def update_chapters(self, spinner, text):
        chapters = list(mapping[text].keys())
        self.chapter_spinner.values = chapters
        if chapters:
            self.chapter_spinner.text = chapters[0]


class ScreenshotPreviewPopup(Popup):
    def __init__(self, pil_image, **kwargs):
        super().__init__(**kwargs)
        self.title = "Screenshot Preview"
        self.size_hint = (0.8, 0.8)
        self.auto_dismiss = False

        w, h = pil_image.size
        if w == 0 or h == 0:
            print("Invalid image size for preview")
            self.dismiss()
            return

        data = pil_image.tobytes()
        texture = Texture.create(size=(w, h))
        texture.blit_buffer(data, colorfmt='rgb', bufferfmt='ubyte')
        texture.flip_vertical()

        img = Image(size_hint=(1, 1), texture=texture, allow_stretch=True, keep_ratio=True)

        scroll = ScrollView(size_hint=(1, 1), do_scroll_x=True, do_scroll_y=True)
        scroll.add_widget(img)

        btn_save = Button(text="Save", size_hint=(None, None), size=(100, 44), background_color=(0.27, 0.55, 0.27, 1))
        btn_copy = Button(text="Copy", size_hint=(None, None), size=(100, 44), background_color=(0.2, 0.4, 0.8, 1))
        btn_cancel = Button(text="Cancel", size_hint=(None, None), size=(100, 44), background_color=(0.8, 0.2, 0.2, 1))

        btn_layout = GridLayout(cols=3, size_hint=(1, None), height=50, spacing=10)
        btn_layout.add_widget(btn_save)
        btn_layout.add_widget(btn_copy)
        btn_layout.add_widget(btn_cancel)

        root = BoxLayout(orientation='vertical', padding=10, spacing=10)
        root.add_widget(scroll)
        root.add_widget(btn_layout)

        self.add_widget(root)
        self.pil_image = pil_image

        btn_save.bind(on_release=self.save)
        btn_copy.bind(on_release=self.copy)
        btn_cancel.bind(on_release=self.cancel)

    def save(self, *args):
        filename = f"Bible_Page_crop_{int(time.time())}.png"
        self.pil_image.save(filename)
        self.dismiss()
        print(f"Crop saved as {filename}")

    def copy(self, *args):
        print("Copy to clipboard not implemented for images. Use platform-specific API.")
        self.dismiss()

    def cancel(self, *args):
        self.dismiss()


class CircleButton(ButtonBehavior, Label):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.size_hint = (None, None)
        self.size = (56, 56)
        self.font_size = 28
        self.color = (1, 1, 1, 1)
        self.text = "☰"
        self.bold = True
        self.background_color = (0.12, 0.12, 0.12, 1)  # dark gray
        with self.canvas.before:
            self.bg_color = Color(*self.background_color)
            self.bg = Ellipse(pos=self.pos, size=self.size)
        self.bind(pos=self.update_canvas, size=self.update_canvas)

    def update_canvas(self, *args):
        self.bg_color.rgba = self.background_color
        self.bg.pos = self.pos
        self.bg.size = self.size


class PDFViewer(FloatLayout):
    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.rect = None
        self.rect_start_x = 0
        self.rect_start_y = 0
        self.screenshot_mode = False
        self.pil_img = None

        self.image_layer = FloatLayout(size_hint=(1, 1), pos_hint={'x': 0, 'y': 0})
        self.add_widget(self.image_layer)
        self.pdf_img = Image(size_hint=(None, None))
        self.image_layer.add_widget(self.pdf_img)

        self.sidebar = SlideSidebar()
        self.sidebar.pos_hint = {'x': 0, 'y': 0}
        self.add_widget(self.sidebar)
        self.sidebar.search_btn.bind(on_release=self.go_to_chapter)

        self.toolbar = BoxLayout(orientation="horizontal", size_hint=(1, None), height=56, padding=[10, 8, 10, 8],
                                 spacing=8, pos_hint={'top': 1})
        self.add_widget(self.toolbar)
        self.toolbar.add_widget(Label(size_hint=(1, 1)))

        self.screenshot_toggle = Button(
            text="Screenshot OFF", size_hint=(None, 1), width=150,
            background_normal="", background_color=(0.85, 0.85, 0.85, 1),
            font_size=15,
        )
        self.screenshot_toggle.bind(on_release=self.toggle_screenshot)
        self.toolbar.add_widget(self.screenshot_toggle)

        self.menu_btn = CircleButton()
        self.menu_btn.pos = (12, Window.height - 72)
        self.menu_btn.bind(on_release=self.toggle_sidebar)
        self.add_widget(self.menu_btn)

        Clock.schedule_once(lambda dt: self.show_page(current_page), 0.1)
        Window.bind(on_resize=self.on_window_resize)

    def toggle_sidebar(self, instance):
        self.sidebar.toggle()
        if self.sidebar.is_open():
            self.menu_btn.text = "×"
            self.menu_btn.background_color = (0.15, 0.65, 0.99, 1)  # blue
        else:
            self.menu_btn.text = "☰"
            self.menu_btn.background_color = (0.12, 0.12, 0.12, 1)  # dark gray
        self.menu_btn.update_canvas()

    def toggle_screenshot(self, instance):
        self.screenshot_mode = not self.screenshot_mode
        if self.screenshot_mode:
            instance.text = "Screenshot ON"
            instance.background_color = (0.5, 0.9, 0.5, 1)
        else:
            instance.text = "Screenshot OFF"
            instance.background_color = (0.85, 0.85, 0.85, 1)
        if not self.screenshot_mode and self.rect:
            self.image_layer.canvas.remove(self.rect)
            self.rect = None

    def go_to_chapter(self, *args):
        book = self.sidebar.book_spinner.text
        chapter = self.sidebar.chapter_spinner.text
        if book in mapping and chapter in mapping[book]:
            page_num = mapping[book][chapter]
            self.show_page(page_num)

    def show_page(self, page_num):
        global current_page
        current_page = page_num
        page = pdf_doc[page_num - 1]
        pix = page.get_pixmap(matrix=fitz.Matrix(zoom_factor, zoom_factor))
        self.pil_img = PILImage.frombytes("RGB", [pix.width, pix.height], pix.samples)

        max_width = Window.width - 40
        max_height = Window.height - self.toolbar.height - 40
        img_ratio = self.pil_img.width / self.pil_img.height
        win_ratio = max_width / max_height

        if img_ratio > win_ratio:
            display_w = max_width
            display_h = int(max_width / img_ratio)
        else:
            display_h = max_height
            display_w = int(max_height * img_ratio)

        pil_img_resized = self.pil_img.resize((display_w, display_h), PILImage.LANCZOS)
        data = pil_img_resized.tobytes()
        texture = Texture.create(size=(display_w, display_h))
        texture.blit_buffer(data, colorfmt='rgb', bufferfmt='ubyte')
        texture.flip_vertical()
        self.pdf_img.texture = texture
        self.pdf_img.size = (display_w, display_h)

        center_x = (Window.width - display_w) / 2
        center_y = (Window.height - self.toolbar.height - display_h) / 2
        self.pdf_img.pos = (center_x, center_y)

        self.menu_btn.pos = (12, Window.height - 72)

    def on_window_resize(self, instance, width, height):
        self.show_page(current_page)

    def on_touch_down(self, touch):
        if getattr(touch, "button", None) == "right":
            return super().on_touch_down(touch)
        if self.screenshot_mode and self.collide_point(*touch.pos) and touch.x > self.sidebar.width:
            self.rect_start_x = touch.x
            self.rect_start_y = touch.y
            with self.image_layer.canvas:
                if self.rect:
                    self.image_layer.canvas.remove(self.rect)
                Color(1, 0, 0, 0.5)
                self.rect = Rectangle(pos=(self.rect_start_x, self.rect_start_y), size=(0, 0))
            return True
        return super().on_touch_down(touch)

    def on_touch_move(self, touch):
        if getattr(touch, "button", None) == "right":
            return super().on_touch_move(touch)
        if self.screenshot_mode and self.rect:
            min_x = self.pdf_img.x
            max_x = self.pdf_img.right
            min_y = self.pdf_img.y
            max_y = self.pdf_img.top

            clamped_x = max(min(touch.x, max_x), min_x)
            clamped_y = max(min(touch.y, max_y), min_y)

            x = min(self.rect_start_x, clamped_x)
            y = min(self.rect_start_y, clamped_y)
            w = abs(clamped_x - self.rect_start_x)
            h = abs(clamped_y - self.rect_start_y)

            self.rect.pos = (x, y)
            self.rect.size = (w, h)
            return True
        return super().on_touch_move(touch)

    def on_touch_up(self, touch):
        if getattr(touch, "button", None) == "right":
            return super().on_touch_up(touch)
        if self.screenshot_mode and self.rect:
            x1, y1 = self.rect.pos
            w, h = self.rect.size
            if w > 2 and h > 2:
                x2, y2 = x1 + w, y1 + h
                img_w, img_h = self.pdf_img.size
                scale_x = self.pil_img.width / img_w
                scale_y = self.pil_img.height / img_h
                rel_x1 = (x1 - self.pdf_img.pos[0])
                rel_y1 = (y1 - self.pdf_img.pos[1])
                rel_x2 = rel_x1 + w
                rel_y2 = rel_y1 + h
                crop_box = (int(rel_x1 * scale_x), int(self.pil_img.height - rel_y2 * scale_y),
                            int(rel_x2 * scale_x), int(self.pil_img.height - rel_y1 * scale_y))
                cropped_img = self.pil_img.crop(crop_box)
                self.image_layer.canvas.remove(self.rect)
                self.rect = None
                preview = ScreenshotPreviewPopup(cropped_img)
                preview.open()
            else:
                self.image_layer.canvas.remove(self.rect)
                self.rect = None
            return True

        if self.screenshot_mode:
            return super().on_touch_up(touch)

        if touch.x < self.sidebar.width:
            return super().on_touch_up(touch)

        dx = touch.x - touch.opos[0]
        dy = touch.y - touch.opos[1]
        if abs(dx) > abs(dy) and abs(dx) > 40:
            if dx < 0 and current_page < pdf_doc.page_count:
                self.show_page(current_page + 1)
                return True
            elif dx > 0 and current_page > 1:
                self.show_page(current_page - 1)
                return True
        elif abs(dy) > 40:
            if dy < 0 and current_page < pdf_doc.page_count:
                self.show_page(current_page + 1)
                return True
            elif dy > 0 and current_page > 1:
                self.show_page(current_page - 1)
                return True

        return super().on_touch_up(touch)


class BibleApp(App):
    def build(self):
        return PDFViewer()


if __name__ == "__main__":
    BibleApp().run()
