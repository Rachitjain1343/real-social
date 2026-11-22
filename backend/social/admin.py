from django.contrib import admin

from .models import Post, Question, Reaction, Report


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("title", "author", "domain", "created_at")
    list_filter = ("domain",)
    search_fields = ("title", "author__username")
    raw_id_fields = ("author",)


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ("post", "reporter", "reason", "resolved", "created_at")
    list_filter = ("resolved",)
    list_editable = ("resolved",)
    raw_id_fields = ("post", "reporter")


admin.site.register(Reaction)
admin.site.register(Question)
admin.site.site_header = "Real Social admin"
